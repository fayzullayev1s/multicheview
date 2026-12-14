# methods the page calls through addJavascriptInterface
-keepclassmembers class com.multipawn.android.** {
    @android.webkit.JavascriptInterface <methods>;
}
