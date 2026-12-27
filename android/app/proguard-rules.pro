# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in /usr/local/Cellar/android-sdk/24.3.3/tools/proguard/proguard-android.txt
# You can edit the include path and order by changing the proguardFiles
# directive in build.gradle.

# MMKV
-keep class com.reactnativemmkv.** { *; }
-keep class com.tencent.mmkv.** { *; }

# React Native Keychain
-keep class com.oblador.keychain.** { *; }
-keep class com.facebook.crypto.** { *; }

# React Native Vision Camera
-keep class com.mrousavy.camera.** { *; }

# React Native WebRTC
-keep class org.webrtc.** { *; }
-keep class com.oney.WebRTCModule.** { *; }
-dontwarn org.webrtc.**

# Firebase Messaging (FCM)
-keep class io.invertase.firebase.** { *; }
-keep class com.google.firebase.messaging.** { *; }
-dontwarn io.invertase.firebase.**

# CallKeep & Audio Recorder
-keep class io.wazo.callkeep.** { *; }
-keep class com.dooboolab.audiorecorderplayer.** { *; }
-dontwarn io.wazo.callkeep.**
-dontwarn com.dooboolab.audiorecorderplayer.**

# React Native Config & FlashList
-keep class com.lugg.RNCConfig.** { *; }
-keep class com.shopify.reactnative.flash_list.** { *; }
