import { checkForUpdate } from "../../sdks/software-delivery/src/index.mjs";

const [origin, packageName, version, platform = "windows", arch = "x64", channel = "stable"] = process.argv.slice(2);
if (!origin || !packageName || !version) {
  console.error("Usage: node check-update.mjs <release-origin> <package> <version> [platform] [arch] [channel]");
  process.exitCode = 2;
} else {
  const result = await checkForUpdate({ origin, package: packageName, version, platform, arch, channel });
  console.log(JSON.stringify(result, null, 2));
}
