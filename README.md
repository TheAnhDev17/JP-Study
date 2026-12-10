# JP Study

App desktop (Windows) học tiếng Nhật cho Comtor / BrSE ngành IT. App dạy từ vựng IT kèm câu dùng thực tế, lên lịch ôn bằng FSRS, có luyện dịch, luyện nói và đóng vai với AI. Giao diện tiếng Việt, mọi thứ chạy trên máy. Phần AI dùng Claude Code bạn đã đăng nhập.

## Tính năng

| Mục | Nội dung |
|---|---|
| Học & ôn | Mỗi ngày N từ mới. Mỗi từ có 3 loại thẻ: nhận nghĩa, điền từ vào câu (gõ đáp án), viết câu Việt → Nhật (AI chấm). Lịch ôn FSRS, nhắc giờ học bằng thông báo Windows |
| Đọc & tra | Furigana (ẩn với từ đã thuộc). Bấm một từ để xem cách đọc, dạng gốc, nghĩa, âm Hán Việt và giải thích theo ngữ cảnh. Bôi đen một cụm để AI giải thích. Phím tắt `Ctrl+Alt+J` tra chữ Nhật copy từ bất kỳ app nào |
| Luyện dịch | Dịch Việt → Nhật. Đề lấy từ câu đã học, ngân hàng câu, hoặc AI ra đề theo chủ đề công việc (báo cáo tiến độ, bug, họp…) |
| Luyện nói | Nhận giọng nói bằng whisper.cpp chạy local, so cách đọc với câu mẫu và tô chỗ đọc sai |
| Hội thoại | Đóng vai với AI theo 7 tình huống công việc hoặc tự nhập; AI sửa từng câu, cuối buổi chấm điểm. Hội thoại cuối tuần tạo từ các từ học trong tuần |
| Bài học | Kính ngữ, ngữ pháp が/を · られる/させる, mẫu mail và câu dùng trong họp. AI chấm mail bạn viết |
| Sổ lỗi & thống kê | Tự gom lỗi từ mọi bài luyện; từ hay quên; lịch học, tỉ lệ nhớ, độ chín của thẻ |
| Đồng bộ | Đồng bộ dữ liệu giữa 2 máy qua Google Drive (API, vùng dữ liệu riêng của app) hoặc một thư mục đồng bộ |

## Cần có

- Windows 10/11, Node.js 22.
- [Claude Code](https://claude.com/claude-code) đã đăng nhập (lệnh `claude` gọi được trong terminal) cho các tính năng AI. Không có thì phần học / ôn / tra vẫn chạy.
- Giọng đọc tiếng Nhật của Windows: Settings › Time & language › Speech › thêm Japanese.
- Luyện nói: model whisper được tải trong màn Luyện nói lần đầu dùng.

## Chạy

```bash
npm install
npm run app        # build rồi mở app
```

Repo **không kèm dữ liệu học**. Lần đầu chạy, app tạo DB trống ở `data/app.db`. Các cách có dữ liệu:

- `npm run import -- "<file.xlsx>"`: nạp file Excel từ vựng theo bố cục các sheet mô tả trong [PLAN.md](PLAN.md#dữ-liệu).
- Trong app: thêm từ thủ công (AI điền nghĩa, ví dụ), nhập file Excel / CSV tự chọn cột, hoặc dán văn bản tiếng Nhật vào màn Đào từ.
- `npm run jmdict`: tải từ điển JMdict (nghĩa tiếng Anh) để tra nhanh không cần AI.
- Đã dùng app trên máy khác: vào Cài đặt › Đồng bộ giữa các máy, đăng nhập Google rồi chọn “Dùng bản dùng chung”.

## Lệnh

| Lệnh | Việc |
|---|---|
| `npm run app` | Build rồi mở app |
| `npm run dev` | API `127.0.0.1:47331` + UI dev `:5180` trong trình duyệt |
| `npm test` / `npm run typecheck` | Vitest / TypeScript |
| `npm run dist` | Bộ cài Windows ở `release/` (có kèm Node, chụp sẵn `data/app.db` hiện tại) |
| `npm run dist:empty` | Bộ cài không kèm dữ liệu |

## Cấu trúc

```
electron/   vỏ Electron: cửa sổ, icon khay, nhắc giờ học, phím tắt tra nhanh
server/     Express + SQLite (better-sqlite3), kuromoji, ts-fsrs, gọi `claude -p`, đồng bộ
src/        React + Vite: pages/ (mỗi màn một file), components/, styles/
shared/     kiểu dùng chung server ↔ UI
test/       Vitest
scripts/    import Excel / JMdict, build server, đóng gói
```

Electron chạy server bằng một tiến trình `node` riêng, nên không phải build lại module native cho Electron. Server chỉ nghe `127.0.0.1`. Dữ liệu nằm hết trong `data/` (bản cài: `%APPDATA%\jp-study-app\data`).

## Tài liệu

- [PLAN.md](PLAN.md): spec, dữ liệu, lộ trình, các quyết định thiết kế, cách đồng bộ và đóng gói.
- [CLAUDE.md](CLAUDE.md): quy ước khi sửa code (dùng cho Claude Code).

Đây là dự án cá nhân. Dữ liệu học (`data/`, file Excel nguồn) không đưa lên repo.
