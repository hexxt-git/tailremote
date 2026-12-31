# The QR scanner's library creates these by name, and shrinking drops their constructors.
-keep class * implements com.google.firebase.components.ComponentRegistrar {
    <init>();
}
