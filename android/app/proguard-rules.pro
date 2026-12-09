# Keep Capacitor bridge, plugins, and WebView JavaScript interfaces intact under R8
-keepattributes JavascriptInterface
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keepclassmembers class * {
    @com.getcapacitor.annotation.CapacitorPlugin <methods>;
}
-keep class com.getcapacitor.** { *; }
-keep class com.chekipocket.app.** { *; }
-dontwarn com.getcapacitor.**
