// Release builds shrink code with R8. WorkManager (used by expo-background-task for watch alerts) creates its
// Room database and its workers by reflection, so R8 removes their constructors and the app crashes at launch:
// "NoSuchMethodException: androidx.work.impl.WorkDatabase_Impl.<init> []". These rules keep them.
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

const marker = '# NecTrader: keep WorkManager reflection targets';
const rules = `
${marker}
-keep class * extends androidx.room.RoomDatabase { <init>(); }
-keep class androidx.work.impl.WorkDatabase_Impl { *; }
-keep class * extends androidx.work.ListenableWorker {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
}
-keep class * extends androidx.work.InputMerger { public <init>(); }
`;

module.exports = function withKeepWorkManager(config) {
  return withDangerousMod(config, ['android', async result => {
    const file = path.join(result.modRequest.platformProjectRoot, 'app', 'proguard-rules.pro');
    const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    if (!current.includes(marker)) fs.writeFileSync(file, current + rules);
    return result;
  }]);
};
