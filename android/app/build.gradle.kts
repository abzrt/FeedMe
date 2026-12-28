plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val feedMeServerUrl: String = (project.findProperty("FEEDME_SERVER_URL") as String?)
    ?: "https://feedme-chat-tech-solution8.vercel.app"

android {
    namespace = "com.feedme.news"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.feedme.news"
        minSdk = 26
        targetSdk = 35
        versionCode = 5
        versionName = "1.2.1-build.5"

        buildConfigField("String", "SERVER_URL", "\"$feedMeServerUrl\"")
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        buildConfig = true
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.work:work-runtime-ktx:2.10.0")
    implementation("androidx.swiperefreshlayout:swiperefreshlayout:1.1.0")
}
