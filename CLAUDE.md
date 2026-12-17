# JP Study App

App desktop học tiếng Nhật cá nhân (1 người dùng, Comtor/BrSE IT). Spec, kiến trúc, dữ liệu, lộ trình và mọi quyết định đã chốt nằm ở **`PLAN.md`**: đọc trước khi sửa.

## Quy tắc

- Đổi spec / hành vi → cập nhật `PLAN.md` ngay trong cùng lượt (mục liên quan, hoặc bảng "Thay đổi sau P4"). Session sau (kể cả trên máy khác) chỉ có `PLAN.md` + file này làm context.
- Git: repo cá nhân `github.com/TheAnhDev17/JP-Study`. Không bao giờ đẩy lên repo / org của công ty. Commit bằng danh tính cấu hình riêng cho repo (`TheAnhDev17` / noreply), không dùng email công ty.
- **Máy công ty không kết nối GitHub**: không có remote, không lưu token / tài khoản cá nhân. Code đi qua file `git bundle` (xem mục "Mang code giữa 2 máy"). Khi người dùng yêu cầu push từ máy công ty: chỉ dùng `npm run push:github` (đăng nhập bằng mã thiết bị, **mở trong Chrome** vì trình duyệt mặc định Edge đang đăng nhập tài khoản công ty; không thêm remote; tự xoá thông tin đăng nhập sau khi push).
- Không commit dữ liệu: `data/` (DB có câu copy từ công việc, nguồn Excel chỉ dùng cá nhân, `sync.json` chứa token Google), bản cài, file `.xlsx`. `.gitignore` đã chặn; kiểm tra lại trước khi commit file mới.
- Trả lời người dùng bằng tiếng Việt. Văn bản trong app: tiếng Việt, ví dụ tiếng Nhật; giải thích do AI sinh ra phải là tiếng Việt (`askJson` trong `server/ai.ts` kiểm tra và hỏi lại).

## Code

- `electron/main.cjs`: vỏ Electron, chạy server bằng `node` riêng (không electron-rebuild); bản cài dùng `node.exe` đóng kèm.
- `server/`: Express 5 + better-sqlite3, nghe `127.0.0.1:47331`. `index.ts` (khởi động, đồng bộ trước khi mở DB) · `app.ts` (route `/api`) · `db.ts` (migration) · `study.ts`/`srs.ts` (FSRS) · `ai.ts` (`claude -p` haiku, cache `ai_cache`) · `nlp.ts` (kuromoji) · `sync.ts` + `gdrive.ts` (đồng bộ 2 máy) · các tính năng P2–P4 mỗi file một phần.
- `src/`: React 19 + Vite, route bằng hash; `pages/` mỗi màn một file, `components/`, `api.ts` (client), CSS chung `src/styles/app.css` (token màu ở `:root`, icon chỉ dùng `lucide-react`).
- `shared/types.ts`: kiểu dùng chung server ↔ UI.
- Schema SQLite: chỉ **thêm** phần tử mới vào `MIGRATIONS` (`server/db.ts`), không sửa migration cũ.

## Lệnh

| Lệnh | Việc |
|---|---|
| `npm install` | Cần Node 22 (cùng major với máy build để có bản dựng sẵn của better-sqlite3) |
| `npm run app` | Build rồi mở app (dữ liệu ở `data/`) |
| `npm run dev` | API :47331 + UI :5180 trong trình duyệt |
| `npm test` / `npm run typecheck` | Vitest / tsc; phải xanh trước khi báo xong |
| `npm run dist` | Bộ cài Windows ở `release/` (kèm bản chụp `data/app.db`) |
| `npm run bundle` | Đóng toàn bộ lịch sử git (mọi nhánh) vào `release/jp-study-app.bundle` |
| `npm run push:github` | Push `main` lên repo cá nhân từ máy công ty, đăng nhập qua Chrome |
| `npm run pack:src` | Nén mã nguồn (bỏ thư mục nặng / dữ liệu) ra `release/`, dùng khi không có git |

## Mang code giữa 2 máy (git bundle)

- Công ty → nhà: (công ty) commit → `npm run bundle` → mang `release/jp-study-app.bundle` về (USB / Drive).
  - Lần đầu ở nhà: `git clone jp-study-app.bundle jp-study-app` → `cd jp-study-app` → `git remote set-url origin https://github.com/TheAnhDev17/JP-Study.git` → đặt `git config user.name TheAnhDev17` + `user.email TheAnhDev17@users.noreply.github.com` → `git push -u origin main`.
  - Các lần sau ở nhà: `git pull <đường dẫn>/jp-study-app.bundle main` → `git push`.
- Nhà → công ty: (nhà) commit + push → `npm run bundle` → (công ty) `git pull <đường dẫn>/jp-study-app.bundle main`.
- Kiểm tra file bundle trước khi pull: `git bundle verify <file>`. Mỗi lúc chỉ sửa ở một máy để tránh xung đột; nếu có xung đột thì gộp như merge thường.

Máy mới: `npm install` → `npm run app` → Cài đặt › Đồng bộ giữa các máy › đăng nhập Google (cùng Client ID với máy kia) → "Dùng bản dùng chung" để lấy dữ liệu học. Bản cài và bản dev cùng dùng cổng 47331: không mở cùng lúc.

## Kiểm tra trước khi báo xong

- `npm test` và `npm run typecheck` xanh.
- Sửa UI: build rồi chụp màn hình (Edge headless `--screenshot` trỏ vào server chạy trên bản sao `data/` ở thư mục tạm) và nhìn lại; chữ ≥4.5:1, có `:focus-visible`, không emoji làm icon.
- Thử tính năng AI / đồng bộ trên **bản sao** DB ở thư mục tạm (cổng khác), không thử trên `data/app.db` thật.
