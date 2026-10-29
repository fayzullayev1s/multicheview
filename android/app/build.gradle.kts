plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Stockfish is not kept in git (100 MB per CPU type): sync.py copies the official Android builds into src/main/jniLibs
// as libstockfish.so, the one name Android lets an app run as a program on every version from 9 up.
android {
    namespace = "app.multichess.android"
    compileSdk = 35

    defaultConfig {
        applicationId = "app.multichess.android"
        minSdk = 28                      // Android 9
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0"
    }

    // one APK per CPU type, so a phone downloads one 76 MB engine instead of two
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

    buildTypes {
        release {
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
