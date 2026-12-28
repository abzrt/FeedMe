package com.feedme.news

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.EditText
import android.widget.FrameLayout
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var pendingWebPermissionRequest: PermissionRequest? = null
    private var updateDialogShown = false
    private var pageLoadedSuccessfully = false
    private val mainHandler = Handler(Looper.getMainLooper())
    private var loadTimeoutRunnable: Runnable? = null

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val callback = filePathCallback ?: return@registerForActivityResult
        val uris = WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
        callback.onReceiveValue(uris)
        filePathCallback = null
    }

    private val webPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { results ->
        val req = pendingWebPermissionRequest ?: return@registerForActivityResult
        if (results.values.all { it }) {
            req.grant(req.resources)
        } else {
            req.deny()
        }
        pendingWebPermissionRequest = null
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Blokir tangkapan layar & sembunyikan pratinjau aplikasi di Recents (privasi ekstra)
        window.setFlags(
            WindowManager.LayoutParams.FLAG_SECURE,
            WindowManager.LayoutParams.FLAG_SECURE
        )

        val rootContainer = FrameLayout(this).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(0xFFFFFFFF.toInt())
        }

        webView = WebView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(0xFFF8F9FA.toInt())
        }
        rootContainer.addView(webView)
        setContentView(rootContainer)

        // Terapkan padding aman untuk status bar, navigation bar, notch, dan keyboard (Android 15 edge-to-edge)
        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { view, windowInsets ->
            val insets = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() or
                    WindowInsetsCompat.Type.displayCutout() or
                    WindowInsetsCompat.Type.ime()
            )
            view.setPadding(insets.left, insets.top, insets.right, insets.bottom)
            WindowInsetsCompat.CONSUMED
        }

        val cookieManager = CookieManager.getInstance()
        cookieManager.setAcceptCookie(true)
        cookieManager.setAcceptThirdPartyCookies(webView, true)

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            useWideViewPort = true
            loadWithOverviewMode = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = true
            cacheMode = WebSettings.LOAD_DEFAULT
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            userAgentString = "$userAgentString FeedMeAndroid/${BuildConfig.VERSION_NAME}"
        }

        webView.addJavascriptInterface(FeedMeJsBridge(), "FeedMeAndroid")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                return false
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                if (url != null && url.startsWith("http")) {
                    pageLoadedSuccessfully = true
                    cancelLoadTimeout()
                }
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame == true) {
                    cancelLoadTimeout()
                    showOfflineFeedMeFallback(error?.description?.toString() ?: "Server tidak dapat dijangkau")
                }
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest?) {
                if (request == null) return
                val needed = mutableListOf<String>()
                if (request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE) &&
                    ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED
                ) {
                    needed.add(Manifest.permission.RECORD_AUDIO)
                }
                if (request.resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE) &&
                    ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED
                ) {
                    needed.add(Manifest.permission.CAMERA)
                }
                if (needed.isEmpty()) {
                    request.grant(request.resources)
                } else {
                    pendingWebPermissionRequest = request
                    webPermissionLauncher.launch(needed.toTypedArray())
                }
            }

            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                this@MainActivity.filePathCallback?.onReceiveValue(null)
                this@MainActivity.filePathCallback = filePathCallback
                return try {
                    val intent = fileChooserParams?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                        type = "*/*"
                        putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("image/*", "video/*"))
                    }
                    fileChooserLauncher.launch(intent)
                    true
                } catch (_: Exception) {
                    this@MainActivity.filePathCallback = null
                    false
                }
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    finish()
                }
            }
        })

        loadFeedMeServer()

        UpdateManager.onUpdateReadyListener = {
            runOnUiThread {
                promptPendingUpdateIfReady()
            }
        }
        WorkManager.getInstance(this).enqueueUniqueWork(
            "feedme_startup_auto_update",
            ExistingWorkPolicy.REPLACE,
            OneTimeWorkRequestBuilder<AutoUpdateWorker>().build()
        )

        if (intent?.getBooleanExtra("trigger_install_update", false) == true) {
            UpdateManager.installDownloadedApk(this)
        }
    }

    override fun onDestroy() {
        UpdateManager.onUpdateReadyListener = null
        cancelLoadTimeout()
        super.onDestroy()
    }

    private fun loadFeedMeServer() {
        pageLoadedSuccessfully = false
        cancelLoadTimeout()
        val serverUrl = UpdateManager.getServerUrl(this)
        webView.loadUrl(serverUrl)

        // Jika server tidak merespons dalam 7 detik, tampilkan FeedMe Berita offline (tidak pernah blank putih)
        loadTimeoutRunnable = Runnable {
            if (!pageLoadedSuccessfully) {
                webView.stopLoading()
                showOfflineFeedMeFallback("Koneksi ke $serverUrl habis waktu.")
            }
        }
        mainHandler.postDelayed(loadTimeoutRunnable!!, 7000L)
    }

    private fun cancelLoadTimeout() {
        loadTimeoutRunnable?.let { mainHandler.removeCallbacks(it) }
        loadTimeoutRunnable = null
    }

    private fun showOfflineFeedMeFallback(reason: String) {
        val currentUrl = UpdateManager.getServerUrl(this)
        val html = """
            <!doctype html>
            <html lang="id">
            <head>
              <meta charset="utf-8" />
              <meta name="viewport" content="width=device-width, initial-scale=1" />
              <title>FeedMe Berita</title>
              <style>
                body { margin:0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif; background:#f8f9fa; color:#202124; }
                header { position:sticky; top:0; background:#fff; border-bottom:1px solid #e5e7eb; padding:14px 16px; display:flex; align-items:center; justify-content:space-between; }
                .logo { font-size:21px; font-weight:700; letter-spacing:-0.4px; user-select:none; }
                .search { width:100%; box-sizing:border-box; margin:12px 0 0; padding:10px 14px; border-radius:999px; border:1px solid #e5e7eb; background:#f1f3f4; font-size:14px; outline:none; }
                main { padding:16px; max-width:640px; margin:0 auto; }
                .card { background:#fff; border:1px solid #e5e7eb; border-radius:16px; padding:16px; margin-bottom:12px; }
                .meta { font-size:12px; color:#5f6368; margin-bottom:6px; }
                .title { font-size:16px; font-weight:600; line-height:1.35; margin:0 0 6px; }
                .desc { font-size:13px; color:#5f6368; line-height:1.45; margin:0; }
                .offline { font-size:12px; color:#5f6368; background:#fff; border:1px dashed #d1d5db; border-radius:12px; padding:12px; margin-bottom:14px; display:flex; justify-content:space-between; align-items:center; gap:8px; }
                .btn { background:#1a73e8; color:#fff; border:none; border-radius:999px; padding:7px 14px; font-size:12px; font-weight:600; }
              </style>
            </head>
            <body>
              <header>
                <div class="logo" id="logo">
                  <span style="color:#4285F4">F</span><span style="color:#EA4335">e</span><span style="color:#FBBC05">e</span><span style="color:#4285F4">d</span><span style="color:#34A853">M</span><span style="color:#EA4335">e</span>
                  <span style="color:#5f6368;font-weight:400;font-size:18px"> Berita</span>
                </div>
                <button class="btn" onclick="FeedMeAndroid.reloadServer()">Muat Ulang</button>
              </header>
              <main>
                <form onsubmit="onSearch(event)">
                  <input id="q" class="search" placeholder="Telusuri topik, lokasi, & sumber berita" />
                </form>
                <div style="height:14px"></div>
                <div class="offline">
                  <span>Mode offline — server belum tersambung (${currentUrl})</span>
                </div>
                <div class="card">
                  <div class="meta">Kompas • 30 menit lalu</div>
                  <h2 class="title">Perkembangan Infrastruktur Digital Nasional Mendorong Pertumbuhan Ekonomi Kreatif</h2>
                  <p class="desc">Ekspansi jaringan fiber optik dan pusat data baru mempercepat adopsi layanan digital di berbagai kota besar.</p>
                </div>
                <div class="card">
                  <div class="meta">DetikInet • 1 jam lalu</div>
                  <h2 class="title">Inovasi Pemrosesan On-Device Membuat Aplikasi Mobile Lebih Cepat dan Hemat Daya</h2>
                  <p class="desc">Generasi terbaru chipset mobile menghadirkan efisiensi tinggi untuk berbagai aktivitas harian pengguna.</p>
                </div>
                <div class="card">
                  <div class="meta">CNBC Indonesia • 2 jam lalu</div>
                  <h2 class="title">Sektor Energi Terbarukan dan Perbankan Dorong Penguatan Pasar Domestik</h2>
                  <p class="desc">Sentimen positif investor mendorong kinerja saham unggulan sepanjang sesi perdagangan pagi ini.</p>
                </div>
              </main>
              <script>
                let taps = [];
                document.getElementById('logo').addEventListener('click', () => {
                  const now = Date.now();
                  taps = taps.filter(t => now - t < 2000);
                  taps.push(now);
                  if (taps.length >= 5) { taps = []; FeedMeAndroid.openServerSettings(); }
                });
                function onSearch(e) {
                  e.preventDefault();
                  const v = (document.getElementById('q').value || '').trim().toLowerCase();
                  if (v === '//vault' || v === '//server') {
                    document.getElementById('q').value = '';
                    FeedMeAndroid.openServerSettings();
                  }
                }
              </script>
            </body>
            </html>
        """.trimIndent()
        webView.loadDataWithBaseURL("https://feedme.local/", html, "text/html", "UTF-8", null)
    }

    private fun showServerSettingsDialog() {
        val input = EditText(this).apply {
            setText(UpdateManager.getServerUrl(this@MainActivity))
            hint = "https://domain-anda.com atau http://192.168.100.27:3000"
            setPadding(48, 32, 48, 32)
        }
        AlertDialog.Builder(this)
            .setTitle("Alamat Server FeedMe")
            .setMessage("Masukkan URL server FeedMe Anda (disimpan otomatis untuk chat & auto-update):")
            .setView(input)
            .setPositiveButton("Simpan & Muat") { _, _ ->
                val url = input.text.toString().trim()
                if (url.startsWith("http://") || url.startsWith("https://")) {
                    UpdateManager.setServerUrl(this, url)
                    loadFeedMeServer()
                }
            }
            .setNegativeButton("Batal", null)
            .show()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (intent.getBooleanExtra("trigger_install_update", false)) {
            UpdateManager.installDownloadedApk(this)
        }
    }

    override fun onResume() {
        super.onResume()
        promptPendingUpdateIfReady()
    }

    private fun promptPendingUpdateIfReady() {
        if (updateDialogShown) return
        val pending = UpdateManager.getPendingUpdate(this) ?: return
        updateDialogShown = true

        AlertDialog.Builder(this)
            .setTitle("Pembaruan FeedMe v${pending.versionName}")
            .setMessage("${pending.changelog}\n\nFile pembaruan sudah diunduh di background. Pasang sekarang tanpa membuka browser?")
            .setPositiveButton("Pasang Sekarang") { _, _ ->
                UpdateManager.installDownloadedApk(this)
                updateDialogShown = false
            }
            .setNegativeButton("Nanti") { dialog, _ ->
                dialog.dismiss()
            }
            .show()
    }

    inner class FeedMeJsBridge {
        @JavascriptInterface
        fun getVersionName(): String = BuildConfig.VERSION_NAME

        @JavascriptInterface
        fun getVersionCode(): Int = BuildConfig.VERSION_CODE

        @JavascriptInterface
        fun checkUpdateNow() {
            val work = OneTimeWorkRequestBuilder<AutoUpdateWorker>().build()
            WorkManager.getInstance(this@MainActivity).enqueueUniqueWork(
                "feedme_manual_update_check",
                ExistingWorkPolicy.REPLACE,
                work
            )
        }

        @JavascriptInterface
        fun installPendingUpdate() {
            runOnUiThread {
                UpdateManager.installDownloadedApk(this@MainActivity)
            }
        }

        @JavascriptInterface
        fun reloadServer() {
            runOnUiThread {
                loadFeedMeServer()
            }
        }

        @JavascriptInterface
        fun openServerSettings() {
            runOnUiThread {
                showServerSettingsDialog()
            }
        }
    }
}
