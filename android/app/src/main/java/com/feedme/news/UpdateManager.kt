package com.feedme.news

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Environment
import android.provider.Settings
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

data class PendingUpdate(
    val versionCode: Int,
    val versionName: String,
    val changelog: String,
    val apkFile: File
)

object UpdateManager {
    private const val PREFS_NAME = "feedme_update_prefs"
    private const val KEY_PENDING_VERSION_CODE = "pending_version_code"
    private const val KEY_PENDING_VERSION_NAME = "pending_version_name"
    private const val KEY_PENDING_CHANGELOG = "pending_changelog"
    private const val KEY_SERVER_URL = "custom_server_url"
    private const val APK_FILE_NAME = "feedme-update.apk"

    @Volatile
    var onUpdateReadyListener: ((PendingUpdate) -> Unit)? = null

    private fun openConnectionFollowingRedirects(
        startUrl: String,
        connectTimeoutMs: Int,
        readTimeoutMs: Int
    ): HttpURLConnection {
        var currentUrl = startUrl
        repeat(6) {
            val conn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                instanceFollowRedirects = true
                connectTimeout = connectTimeoutMs
                readTimeout = readTimeoutMs
                setRequestProperty("User-Agent", "FeedMeAndroid/${BuildConfig.VERSION_NAME}")
            }
            val code = conn.responseCode
            if (code == HttpURLConnection.HTTP_MOVED_PERM ||
                code == HttpURLConnection.HTTP_MOVED_TEMP ||
                code == HttpURLConnection.HTTP_SEE_OTHER ||
                code == 307 ||
                code == 308
            ) {
                val location = conn.getHeaderField("Location")
                conn.disconnect()
                if (location.isNullOrBlank()) return conn
                currentUrl = URL(URL(currentUrl), location).toString()
            } else {
                return conn
            }
        }
        throw IllegalStateException("Too many redirects for $startUrl")
    }

    fun getServerUrl(context: Context): String {
        val saved = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(KEY_SERVER_URL, null)
            ?.trim()
            ?.trimEnd('/')
        return if (!saved.isNullOrBlank()) saved else BuildConfig.SERVER_URL.trimEnd('/')
    }

    fun setServerUrl(context: Context, url: String) {
        val normalized = url.trim().trimEnd('/')
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
            .putString(KEY_SERVER_URL, normalized)
            .apply()
    }

    private fun getApkFile(context: Context): File {
        val dir = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS)
            ?: context.filesDir
        return File(dir, APK_FILE_NAME)
    }

    /**
     * Dipanggil di background thread (WorkManager).
     * Mengunduh APK baru secara senyap tanpa membuka browser dan memverifikasi SHA-256.
     */
    fun checkAndDownloadInBackground(context: Context): PendingUpdate? {
        val baseUrl = getServerUrl(context)
        val conn = openConnectionFollowingRedirects("$baseUrl/api/app/release", 10_000, 15_000)

        val responseJson = try {
            if (conn.responseCode != HttpURLConnection.HTTP_OK) return null
            conn.inputStream.bufferedReader().use { it.readText() }
        } finally {
            conn.disconnect()
        }

        val json = JSONObject(responseJson)
        val remoteVersionCode = json.optInt("versionCode", 0)
        val remoteVersionName = json.optString("versionName", "")
        val apkUrlPath = json.optString("apkUrl", "")
        val expectedSha256 = json.optString("sha256", "").lowercase()
        val changelog = json.optString("changelog", "Pembaruan FeedMe tersedia.")

        if (remoteVersionCode <= BuildConfig.VERSION_CODE || apkUrlPath.isBlank()) {
            clearPendingUpdate(context)
            return null
        }

        val targetFile = getApkFile(context)

        // Jika versi ini sudah terunduh & valid sebelumnya, tidak perlu unduh ulang
        val existing = getPendingUpdate(context)
        if (existing != null && existing.versionCode == remoteVersionCode) {
            if (expectedSha256.isBlank() || sha256Of(targetFile) == expectedSha256) {
                onUpdateReadyListener?.invoke(existing)
                return existing
            }
        }

        // Unduh APK langsung ke penyimpanan lokal aplikasi (mengikuti redirect GitHub Releases, tanpa browser)
        val fullApkUrl = if (apkUrlPath.startsWith("http")) {
            apkUrlPath
        } else {
            "$baseUrl$apkUrlPath"
        }

        val tmpFile = File(targetFile.parentFile, "$APK_FILE_NAME.tmp")
        val downloadConn = openConnectionFollowingRedirects(fullApkUrl, 15_000, 90_000)

        try {
            if (downloadConn.responseCode != HttpURLConnection.HTTP_OK) return null
            BufferedInputStream(downloadConn.inputStream).use { input ->
                FileOutputStream(tmpFile).use { output ->
                    val buffer = ByteArray(16 * 1024)
                    var read: Int
                    while (input.read(buffer).also { read = it } != -1) {
                        output.write(buffer, 0, read)
                    }
                    output.flush()
                }
            }
        } finally {
            downloadConn.disconnect()
        }

        if (expectedSha256.isNotBlank()) {
            val actualHash = sha256Of(tmpFile)
            if (actualHash != expectedSha256) {
                tmpFile.delete()
                return null
            }
        }

        if (targetFile.exists()) targetFile.delete()
        tmpFile.renameTo(targetFile)

        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
            .putInt(KEY_PENDING_VERSION_CODE, remoteVersionCode)
            .putString(KEY_PENDING_VERSION_NAME, remoteVersionName)
            .putString(KEY_PENDING_CHANGELOG, changelog)
            .apply()

        val pending = PendingUpdate(
            versionCode = remoteVersionCode,
            versionName = remoteVersionName,
            changelog = changelog,
            apkFile = targetFile
        )
        onUpdateReadyListener?.invoke(pending)
        return pending
    }

    fun getPendingUpdate(context: Context): PendingUpdate? {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val code = prefs.getInt(KEY_PENDING_VERSION_CODE, 0)
        if (code <= BuildConfig.VERSION_CODE) {
            return null
        }
        val file = getApkFile(context)
        if (!file.exists() || file.length() == 0L) {
            return null
        }
        return PendingUpdate(
            versionCode = code,
            versionName = prefs.getString(KEY_PENDING_VERSION_NAME, "") ?: "",
            changelog = prefs.getString(KEY_PENDING_CHANGELOG, "") ?: "",
            apkFile = file
        )
    }

    fun clearPendingUpdate(context: Context) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().clear().apply()
        val file = getApkFile(context)
        if (file.exists()) file.delete()
    }

    /**
     * Memasang APK yang sudah diunduh di background menggunakan FileProvider
     * secara langsung dari dalam aplikasi (tanpa membuka browser).
     */
    fun installDownloadedApk(context: Context) {
        val pending = getPendingUpdate(context) ?: return

        if (!context.packageManager.canRequestPackageInstalls()) {
            val permIntent = Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:${context.packageName}")
            ).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(permIntent)
            return
        }

        val apkUri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            pending.apkFile
        )

        val installIntent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(apkUri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(installIntent)
    }

    private fun sha256Of(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        FileInputStream(file).use { fis ->
            val buf = ByteArray(16 * 1024)
            var n: Int
            while (fis.read(buf).also { n = it } != -1) {
                digest.update(buf, 0, n)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }
}
