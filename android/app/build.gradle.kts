plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

android {
    namespace = "dev.repoinsights"
    compileSdk = 35

    defaultConfig {
        applicationId = "dev.repoinsights"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0"
        for (name in listOf("FCM_PROJECT_ID", "FCM_APP_ID", "FCM_SENDER_ID", "FCM_API_KEY")) {
            val value = providers.environmentVariable(name).orElse("").get()
            require(value.matches(Regex("[A-Za-z0-9_:-]*"))) { "Invalid Firebase configuration" }
            buildConfigField("String", name, "\"$value\"")
        }
    }
    buildFeatures { compose = true; buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

kotlin { jvmToolchain(17) }

dependencies {
    implementation(platform("androidx.compose:compose-bom:2025.02.00"))
    implementation("androidx.activity:activity-compose:1.10.1")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.foundation:foundation")
    implementation("com.google.firebase:firebase-messaging:24.1.0")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("com.google.code.gson:gson:2.12.1")
    testImplementation("junit:junit:4.13.2")
    testImplementation("com.squareup.okhttp3:mockwebserver:4.12.0")
}
