// The app's version is the one in package.json. Play orders updates by an integer, the versionCode, which
// android/app/build.gradle makes from it the same way.

/** "1.2.3" -> 10203. Throws on anything that would not sort right: minor and patch have two digits each. */
export function versionCode(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) throw new Error(`The version "${version}" in package.json must be major.minor.patch.`);
  const [major, minor, patch] = match.slice(1).map(Number);
  if (minor > 99 || patch > 99) throw new Error(`The version "${version}": minor and patch must stay below 100, or a newer release would sort below an older one.`);
  return major * 10000 + minor * 100 + patch;
}
