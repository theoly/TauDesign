import { extractClassWhitelist } from '../../utils/cssCompiler';
import { getBaseCss, type DeviceProfile } from '../../styles/baseCss';
import { listProjects } from '../../utils/projectRegistry';
import { invokeMcp, isDesktopRuntime } from './runtime';

function isDeviceProfile(value: string | undefined): value is DeviceProfile {
  return value === 'pc' || value === 'mobile';
}

/** Publish class whitelist for one project (derived from device base.css). */
export async function publishWhitelistForProject(
  projectId: string,
  deviceProfile: DeviceProfile,
): Promise<void> {
  if (!isDesktopRuntime()) return;
  const classes = extractClassWhitelist(getBaseCss(deviceProfile));
  await invokeMcp('mcp_publish_whitelist', {
    input: { projectId, deviceProfile, classWhitelist: classes },
  });
}

/** Refresh whitelist cache for every registered project with a known device. */
export async function publishWhitelistCaches(): Promise<void> {
  if (!isDesktopRuntime()) return;
  const projects = listProjects();
  for (const meta of projects) {
    if (!isDeviceProfile(meta.deviceProfile)) continue;
    await publishWhitelistForProject(meta.id, meta.deviceProfile);
  }
}
