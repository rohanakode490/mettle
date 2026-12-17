const fs = require('fs');
const path = require('path');

const rootDir = path.join(__dirname, '..');
const buildGradlePath = path.join(rootDir, 'android', 'build.gradle');
const gradlePropertiesPath = path.join(rootDir, 'android', 'gradle.properties');

// 1. Update android/build.gradle
if (fs.existsSync(buildGradlePath)) {
  let content = fs.readFileSync(buildGradlePath, 'utf8');
  if (!content.includes('minSdkVersion = Integer.parseInt')) {
    const extBlock = `buildscript {
  ext {
    buildToolsVersion = findProperty('android.buildToolsVersion') ?: '35.0.0'
    minSdkVersion = Integer.parseInt(findProperty('android.minSdkVersion') ?: '24')
    compileSdkVersion = Integer.parseInt(findProperty('android.compileSdkVersion') ?: '36')
    targetSdkVersion = Integer.parseInt(findProperty('android.targetSdkVersion') ?: '35')
    kotlinVersion = findProperty('android.kotlinVersion') ?: '2.1.20'
  }
`;
    content = content.replace('buildscript {', extBlock);
    content = content.replace("maven { url 'https://www.jitpack.io' }", "maven { url = uri('https://www.jitpack.io') }");
    fs.writeFileSync(buildGradlePath, content, 'utf8');
    console.log('Patched android/build.gradle successfully.');
  }
}

// 2. Update android/gradle.properties
if (fs.existsSync(gradlePropertiesPath)) {
  let props = fs.readFileSync(gradlePropertiesPath, 'utf8');
  props = props.replace(/org\.gradle\.jvmargs=.*/g, 'org.gradle.jvmargs=-Xmx4096m -XX:MaxMetaspaceSize=1024m');
  props = props.replace(/android\.compileSdkVersion=.*/g, 'android.compileSdkVersion=36');
  if (!props.includes('android.compileSdkVersion=36')) {
    props += '\nandroid.compileSdkVersion=36\n';
  }
  if (!props.includes('android.minSdkVersion=24')) {
    props += '\nandroid.minSdkVersion=24\n';
  }
  fs.writeFileSync(gradlePropertiesPath, props, 'utf8');
  console.log('Patched android/gradle.properties successfully.');
}

// 3. Sign release builds with the permanent keystore (decoded to android/app/release.keystore by CI).
// Without secrets the APK keeps Expo's template debug key, which is public but the same on every build.
// Moving to the permanent key requires one uninstall on each phone.
const appGradlePath = path.join(rootDir, 'android', 'app', 'build.gradle');
if (!process.env.ANDROID_KEYSTORE_PASSWORD) {
  console.warn('ANDROID_KEYSTORE_PASSWORD is not set; signing the release APK with the template debug key.');
} else if (fs.existsSync(appGradlePath)) {
  for (const v of ['ANDROID_KEYSTORE_PASSWORD', 'ANDROID_KEY_ALIAS', 'ANDROID_KEY_PASSWORD']) {
    if (!process.env[v]) throw new Error(`${v} is not set; refusing to build a debug-signed release APK.`);
  }
  if (!fs.existsSync(path.join(rootDir, 'android', 'app', 'release.keystore'))) {
    throw new Error('android/app/release.keystore is missing; refusing to build a debug-signed release APK.');
  }
  let gradle = fs.readFileSync(appGradlePath, 'utf8');
  if (!gradle.includes('signingConfigs.release')) {
    gradle = gradle.replace(
      'signingConfigs {\n',
      `signingConfigs {
        release {
            storeFile file('release.keystore')
            storePassword System.getenv('ANDROID_KEYSTORE_PASSWORD')
            keyAlias System.getenv('ANDROID_KEY_ALIAS')
            keyPassword System.getenv('ANDROID_KEY_PASSWORD')
        }
`
    );
    const patched = gradle.replace(/(buildTypes \{[\s\S]*?release \{[\s\S]*?)signingConfig signingConfigs\.debug/, '$1signingConfig signingConfigs.release');
    if (patched === gradle) throw new Error('Could not find the release signingConfig in android/app/build.gradle.');
    fs.writeFileSync(appGradlePath, patched, 'utf8');
    console.log('Patched android/app/build.gradle release signing successfully.');
  }
}
