# Android companion

Kotlin and Jetpack Compose display aggregate or per-repository dashboard totals and daily metrics. A successful refresh saves a device-local snapshot encrypted with an Android Keystore AES key. The dashboard shows when it is serving cached data. Firebase Messaging handles traffic-spike notifications when enabled.

## Build and test

Use JDK 17 and Android SDK Platform 35 with build-tools 35.0.0.

```sh
sdkmanager 'platform-tools' 'platforms;android-35' 'build-tools;35.0.0'
cd android
./gradlew assembleDebug testDebugUnitTest lintDebug
```

The APK is at `app/build/outputs/apk/debug/app-debug.apk`. Start the web demo, connect repositories, and choose `Create Android access token` in `Account settings`. For an Android emulator with the debug build, replace the demo URL's loopback host with `10.0.2.2` and enter the token. For a connected device, forward the printed port with `adb reverse tcp:<port> tcp:<port>` and use the printed loopback URL. Production builds require HTTPS. The Android token can read dashboards and register notifications, and expires after 30 days.

For real push, provide `FCM_PROJECT_ID`, `FCM_APP_ID`, `FCM_SENDER_ID`, and `FCM_API_KEY` at build time. Those identify the Firebase Android application. Configure the web worker separately with its server-side Firebase identity. See the [device and delivery check](../docs/DEPLOY.md#notifications).

From the repository root, `TEST_PART=android make test` runs this part’s CI checks.
