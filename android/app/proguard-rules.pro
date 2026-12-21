# methods the page calls through addJavascriptInterface
-keepclassmembers class com.multicheview.android.** {
    @android.webkit.JavascriptInterface <methods>;
}
