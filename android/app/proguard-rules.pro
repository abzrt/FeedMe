# ProGuard rules for FeedMe
-keepclassmembers class com.feedme.news.MainActivity$FeedMeJsBridge {
    @android.webkit.JavascriptInterface <methods>;
}
