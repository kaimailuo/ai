import { checkReleaseNotices } from './helpers/release-notices';

void checkReleaseNotices(process.cwd()).then((result) => {
  console.log(JSON.stringify(result, null, 2));
}).catch((cause: unknown) => {
  console.error(cause instanceof Error ? cause.message : '通知材料核对失败。'); process.exitCode = 1;
});
