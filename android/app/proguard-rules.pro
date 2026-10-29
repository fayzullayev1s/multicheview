# methods the page calls through addJavascriptInterface
-keepclassmembers class app.multichess.android.** {
    @android.webkit.JavascriptInterface <methods>;
}
