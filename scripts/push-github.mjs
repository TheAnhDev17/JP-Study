/**
 * Push main to the personal GitHub repo from a machine whose default browser is signed in to another account.
 * Sign-in uses a device code, so the page can be opened in Chrome (the normal flow always opens the Windows default browser).
 * No remote is added and the personal credential is erased afterwards, whether the push works or not.
 */
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const USER = 'TheAnhDev17';
const URL = `https://${USER}@github.com/${USER}/JP-Study.git`;
const chrome = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]
  .filter(Boolean)
  .map((d) => path.join(d, 'Google', 'Chrome', 'Application', 'chrome.exe'))
  .find((p) => fs.existsSync(p));
if (!chrome) {
  console.error('Không thấy Chrome: dừng, không đăng nhập bằng trình duyệt khác.');
  process.exit(1);
}

const erase = () => execFileSync('git', ['credential-manager', 'erase'], { input: `protocol=https\nhost=github.com\nusername=${USER}\n\n` });
const git = spawn('git', ['push', URL, 'main'], { stdio: 'inherit', env: { ...process.env, GCM_GITHUB_AUTHMODES: 'device' } });
console.log('Chrome sẽ mở trang nhập mã. Nhập mã trong cửa sổ Git Credential Manager, kiểm tra đúng tài khoản', USER);
spawn(chrome, ['https://github.com/login/device'], { detached: true, stdio: 'ignore' }).unref();
git.on('exit', (code) => {
  erase();
  console.log(code ? 'Push chưa được.' : 'Push xong.', 'Đã xoá thông tin đăng nhập cá nhân khỏi máy.');
  process.exit(code ?? 1);
});
