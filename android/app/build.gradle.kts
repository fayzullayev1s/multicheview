import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// The release key stays on this Mac (android/keystore.properties + multip-awn-release.keystore, both outside git).
// Every later APK must be signed with the same key, or the phone refuses it as an update.
val signing = Properties().apply { rootProject.file("keystore.properties").takeIf { it.exists() }?.inputStream()?.use { load(it) } }

// Stockfish is not kept in git (100 MB per CPU type): sync.py copies the official Android builds into src/main/jniLibs
// as libstockfish.so, the one name Android lets an app run as a program on every version from 9 up.
android {
    namespace = "com.multipawn.android"
    compileSdk = 35

    defaultConfig {
        // The ID of the published 0.2.0 APK: with any other, Android installs a second app and the old games stay behind.
        applicationId = "app.multichess.android"
        minSdk = 28                      // Android 9
        targetSdk = 35
        versionCode = 2
        versionName = "0.2.0"
    }

    // one APK per CPU type, so a phone gets one Stockfish (about 100 MB) instead of two
    splits {
        abi {
            isEnable = true
            reset()
            include("arm64-v8a", "armeabi-v7a")
            isUniversalApk = false
        }
    }

    packaging {
        jniLibs { useLegacyPackaging = true }        // unpack libstockfish.so to nativeLibraryDir, where it may be executed
    }

    signingConfigs {
        if (signing.isNotEmpty()) create("release") {
            storeFile = rootProject.file(signing.getProperty("storeFile"))
            storePassword = signing.getProperty("storePassword")
            keyAlias = signing.getProperty("keyAlias")
            keyPassword = signing.getProperty("keyPassword")
        }
    }

    buildTypes {
        release {
            signingConfigs.findByName("release")?.let { signingConfig = it }
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
    buildFeatures { buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    androidResources { noCompress += listOf("html", "jpg", "svg", "tsv") }
}

dependencies {
    implementation("androidx.webkit:webkit:1.12.1")
}
