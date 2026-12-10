// Windows builds: codegen objects for native modules can exceed the 248-character directory limit of the
// Ninja bundled with the Android SDK. A CMake object path limit lets CMake hash those paths instead.
const { withAppBuildGradle } = require('expo/config-plugins');

const line = 'externalNativeBuild { cmake { arguments "-DCMAKE_OBJECT_PATH_MAX=240" } }';

module.exports = function withWindowsCmakePaths(config) {
  return withAppBuildGradle(config, result => {
    if (!result.modResults.contents.includes('CMAKE_OBJECT_PATH_MAX')) {
      result.modResults.contents = result.modResults.contents.replace(
        /(\n\s*defaultConfig\s*\{\n)/,
        `$1        ${line}\n`,
      );
    }
    return result;
  });
};
