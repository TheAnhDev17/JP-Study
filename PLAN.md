# JP Study App — Plan

> Quy ước: mọi thay đổi spec / hành vi đều ghi vào file này (mục liên quan + "Thay đổi sau P4") để session sau có đủ context.

App học tiếng Nhật cá nhân (1 người dùng) cho Comtor/BrSE: học từ vựng IT rồi học ngay **câu dùng thực tế**, ôn lặp lại theo lịch FSRS, tra từ trong câu. Mã nguồn: repo cá nhân `github.com/TheAnhDev17/JP-Study`; máy công ty không kết nối GitHub, code đi qua `git bundle` (`npm run bundle`, cách làm trong `CLAUDE.md`). Không bao giờ đẩy lên repo công ty. Không commit / phát hành data (`data/` bị `.gitignore` chặn; nguồn Excel từ nhóm Facebook, chỉ dùng cá nhân). Hướng dẫn cho Claude: `CLAUDE.md`.

## Kiến trúc

| Lớp | Công nghệ | Ghi chú |
|---|---|---|
| Vỏ app | Electron (`electron/main.cjs`) | Cửa sổ + icon khay + nhắc giờ học; đóng cửa sổ = ẩn xuống khay |
| Server local | Express + SQLite (`server/`), chạy bằng `node` hệ thống, nghe `127.0.0.1:47331` | Không build lại native module cho Electron |
| UI | React + Vite (`src/`) | Tách từ/furigana lấy từ server |
| NLP | `kuromoji` (tách từ, cách đọc, dạng gốc) | Chạy trong server |
| Từ điển | Ngân hàng từ của mình → JMdict (`npm run jmdict`, nghĩa tiếng Anh, chỉ làm gợi ý) → Claude dịch sang tiếng Việt | |
| AI | `claude -p` của Claude Code đã đăng nhập, model haiku, không tool, kết quả cache vào DB | |
| Lịch ôn | `ts-fsrs` | |
| Phát âm | Web Speech API, giọng ja-JP của Windows (Haruka/Ayumi/Sayaka/Ichiro) | |

Dữ liệu: `data/app.db`. Sao lưu = copy thư mục `data/`.

## Dữ liệu

| Bảng | Nội dung |
|---|---|
| `notes` | Từ: word, reading, han_viet, meaning_vi, meaning_en, usage, note, source, tags, rank (thứ tự học), introduced_at, wanted_at (chọn vào "Cần học hôm nay") |
| `sentences` | Câu: jp, vi, note_id, source, ai. Câu AI ra đề luyện dịch: `note_id` NULL, `source = 'ai-translate'` |
| `cards` | Thẻ ôn theo loại (`recognize` từ→nghĩa, `cloze` điền từ vào câu, `write` dịch câu VN→JP có AI chấm, bắt đầu từ hôm sau), trạng thái FSRS, due |
| `reviews` | Lịch sử chấm |
| `settings` | Số từ mới/ngày, giờ nhắc, furigana, giọng đọc |
| `ai_cache`, `dict` | Cache AI, JMdict |
| `speech_attempts` | Lượt nói (P3): câu, transcript, điểm |
| `mistakes` | Sổ lỗi: kind (`write`/`speak`/`roleplay`/`keigo`/`grammar`/`mail`), context, wrong, fix, why, count, resolved_at; UNIQUE(kind, wrong, fix) |
| `write_attempts` | Điểm theo loại (viết / kính ngữ / mail / đóng vai) cho Thống kê |
| `roleplays` | Buổi đóng vai: scenario, brief, messages (JSON), summary |
| `lessons` | Kính ngữ, cặp nói sai→đúng, bài mail/họp, mẫu mail (nạp từ Excel; `npm run import` xoá & nạp lại) |
| `translate_attempts` | Lượt dịch: sentence_id, answer, score (0 = "Chịu"), grade (JSON kết quả AI: verdict, corrected, natural, issues, comment), via (`translate` = Luyện dịch, `card` = thẻ viết khi ôn) |
| `drill_attempts` | Lượt làm bài tập ở Bài học: drill (`nuance`, `transform`, `particle`, `keigo`, `keigo-rewrite`, `mail`), grp, prompt, answer, result (`correct`, `acceptable`, `wrong`, `skip`), detail (JSON: đáp án, giải thích, kết quả AI) |

Import từ Excel gốc (`npm run import -- "<file.xlsx>"`):

| Sheet | Xử lý | Thứ tự học |
|---|---|---|
| 5 từ vựng IT (FlashCard) | Tách `1️⃣ 洗い出す（あらいだす）`, nghĩa, khi nào dùng, câu ví dụ (🔹 câu / (dịch)), note | 1 (bộ lõi) |
| từ vựng IT- on job | Từ, đọc, âm Hán, nghĩa, cụm ví dụ | 2 |
| Japanese for IT | Nhật / Anh / Việt | 3 |
| BJT語彙 | `撤収 /てっしゅう/`, nghĩa, ví dụ | 4 |
| Short thread | Cụm/câu thực tế + nghĩa | 5 |
| Mỗi ngày 5 từ IT, PMP dictionary | Trùng sheet FlashCard → bỏ | — |
| MailPresentation, Bố cục email, 尊敬語 | Vào bảng `lessons` (màn hình Bài học) | — |

Trùng từ giữa các sheet → gộp, giữ trường đầy đủ hơn.

## Luồng học mỗi ngày

1. Ôn thẻ đến hạn (FSRS).
2. Học N từ mới (mặc định 5): xem nghĩa, khi nào dùng, câu ví dụ, nghe đọc → tạo thẻ `recognize` + `cloze` (nếu có câu chứa từ) + `write` (đến hạn sau 20 giờ, tắt được trong Cài đặt).
   - Thẻ `cloze` có ô gõ: gõ đúng chữ trong câu hoặc cách đọc → "Đúng" (gợi ý Nhớ); gõ dạng từ điển khi câu cần chia → "Đúng từ — nhưng trong câu cần chia" (gợi ý Nhớ); sai → gợi ý Quên; bỏ trống → chỉ lật đáp án.
   - **Cần học hôm nay**: bấm từ / bôi đen cụm, ngữ pháp hoặc cả câu ở bất kỳ đâu → "Học hôm nay" (chưa học) hoặc "Ôn lại hôm nay" (đã học → các thẻ đến hạn ngay). Mục chọn học ngay trong "Học từ mới", đứng đầu và **không tính vào** số từ mới/ngày. Chưa học thì còn trong danh sách các ngày sau; đã học / đã ôn thì hết ngày học sẽ rời danh sách. Danh sách hiện ở màn Hôm nay (bỏ được từng mục).
3. Luyện ngay trong phiên; thẻ đang học quay lại sau vài phút.
4. Nhắc giờ học bằng thông báo Windows khi còn thẻ đến hạn / từ mới.
5. Mọi câu tiếng Nhật: furigana (ẩn với từ đã thuộc), bấm từ → khung tra (đọc, gốc, nghĩa, Hán Việt, AI giải thích theo ngữ cảnh, thêm vào bộ học); bôi đen cụm → AI giải thích cụm.

## Lộ trình

| Giai đoạn | Nội dung | Trạng thái |
|---|---|---|
| P1 | Import Excel + làm sạch; học N từ/ngày; flashcard + điền từ; FSRS; TTS; nhắc giờ học; furigana + bấm từ để tra; thêm từ từ khung tra | Xong |
| P2 | Viết câu (VN→JP) có AI chấm; thêm từ thủ công + AI điền; import file Excel/CSV mới (chọn cột); giải thích cả câu; dán văn bản → đào từ; phím tắt tra mọi nơi (`Ctrl+Alt+J`, nghĩa tiếng Việt ngắn tự dịch, giải thích chi tiết khi bấm "Giải thích sâu") | Xong |
| P3 | Nói: whisper.cpp local → so cách đọc với câu mẫu, tô chỗ sai; Azure Pronunciation Assessment (tuỳ chọn) | Xong (whisper); Azure chưa làm |
| P4 | Đóng vai với AI (báo cáo tiến độ, hỏi spec, xin lỗi bug); sổ lỗi sai; bài kính ngữ / mail; hội thoại cuối tuần; thống kê | Xong |

### P4 — đã làm

| Màn hình | Nội dung |
|---|---|
| Hội thoại › Đóng vai | 7 tình huống có sẵn + tự nhập; AI bịa dữ kiện, đóng vai người Nhật, chấm & sửa từng câu (gõ tiếng Việt = hỏi cách nói), trả lời bằng giọng (whisper) được; "Kết thúc & chấm" → điểm, điểm mạnh / cần sửa, câu nên thuộc |
| Hội thoại › Hội thoại tuần | AI viết hội thoại 8–12 lượt từ các từ học trong 7 ngày, nghe cả bài, bản dịch, 3 câu hỏi đọc hiểu; "Tạo bài khác" |
| Bài học | Kính ngữ: bảng 30 động/danh từ + 7 cặp nói sai→đúng (sheet 尊敬語), luyện nhanh (chấm cục bộ), viết lại câu (AI ra đề & chấm). Mail & họp: 58 bài (MailPresentation) + 15 mẫu mail (Bố cục email, đã sửa lỗi gõ như 早遠→早速, 進歩→進捗). Viết mail: AI chấm bố cục 件名…署名, lỗi, bản viết lại |
| Sổ lỗi | Tự gom lỗi từ thẻ viết, luyện nói (từ đọc sai), đóng vai, kính ngữ, mail; lặp lại = đếm + mở lại; gõ lại đúng (so cả cách đọc) = gỡ; tab "Từ hay quên" (quên ≥ 2 lần) → "Ôn lại ngay" |
| Thống kê | Lịch học 17 tuần, lượt ôn 30 ngày, thẻ đến hạn 14 ngày, độ chín thẻ; tỉ lệ nhớ, điểm nói / viết TB 30 ngày; mỗi biểu đồ có "Xem bảng" |

Bảng mới: `mistakes`, `write_attempts` (điểm viết / kính ngữ / mail / đóng vai), `roleplays`, `lessons` (nạp cùng `npm run import`). AI luôn bị kiểm tra giải thích có phải tiếng Việt không; không phải thì hỏi lại 1 lần.

## Thay đổi sau P4

| Thay đổi | Chi tiết |
|---|---|
| Đọc 間 đúng | kuromoji/IPADIC đọc 間 = ま sau の / tính từ → sửa thành あいだ (`fixReadings` trong `server/nlp.ts`; この間・その間・あの間 = …あいだ); 間に合う, 担当者間 giữ nguyên |
| Điền từ có ô gõ | Xem "Luồng học mỗi ngày" bước 2 (so sánh làm ở client, `checkCloze` trong `src/pages/Review.tsx`) |
| Bài học › Ngữ pháp | Bài "が/を · られる/させる": quy tắc tự xảy ra → が / có người làm → を, 17 cặp tự/tha động từ IT, 6 dạng られる/させる/させていただく/させられる, 3 trường hợp trợ từ đặc biệt; luyện 10 câu ngẫu nhiên trong 25 câu (chọn trợ từ / dạng động từ, phím 1–3), sai → Sổ lỗi loại `grammar` (lưu cả câu sai và câu đúng). Nội dung viết cứng ở `src/data/grammar.ts` (không phụ thuộc Excel) |
| Ngữ pháp › Viết lại câu | 80 bài viết lại câu tình huống công việc, 20 bài mỗi thể: bị động (gồm bị động gây phiền và bị động sở hữu), khả năng (〜ことができる → thể khả năng), sai khiến (gồm 〜させてください / させていただきます, 待たせてしまう), bị động sai khiến. Lọc theo thể, mỗi lượt 10 câu ngẫu nhiên; Enter để kiểm tra. Chấm cục bộ (`/api/grammar/check`): trùng 1 đáp án hoặc cùng cách đọc (gõ hiragana) → đúng, không gọi AI. Sau khi kiểm tra: hiện các đáp án (câu mẫu kèm nghĩa tiếng Việt) và giải thích; khác đáp án → có nút "nhờ AI chấm" (`gradeTransform`, chấp nhận cách viết khác nếu đúng; dạng bỏ ら = tạm được). Sai → Sổ lỗi loại `grammar` (lúc bấm "Câu tiếp"; nếu đã nhờ AI thì server ghi). Có bảng chia 4 thể. Dữ liệu viết cứng ở `src/data/transform.ts` |
| Ngữ pháp › Chọn sắc thái | 32 tình huống (8 mỗi nhóm): bị động đổ lỗi vs tự động từ khách quan · tôn kính vs bị động (cùng 〜られる, nội/ngoại) · sai khiến áp đặt vs させていただく / てもらう · khả năng chắc chắn vs できそう / 見込み / いたしかねます. Mỗi câu 3 lựa chọn đều gần đúng, chỉ 1 hợp tình huống; lọc theo nhóm, 10 câu/lượt, phím 1–3, sai → Sổ lỗi `grammar`. Có khung "Quy tắc chọn sắc thái". Dữ liệu `src/data/nuance.ts` (đáp án luôn ở vị trí 0, UI xáo) |
| Luyện dịch (menu riêng) | Việt → Nhật. Nguồn: câu của từ đã học / cả ngân hàng (525 câu có bản dịch) — chưa làm trước, điểm thấp trước — hoặc AI ra 6 câu theo chủ đề (8 chủ đề + tự nhập, độ dài ngắn/vừa/dài, ưu tiên từ đã học, kèm gợi ý từ khoá). Chấm: giống hệt câu mẫu = 100, cùng cách đọc = 95 (không gọi AI), còn lại AI chấm (`gradeTranslation` dùng chung với thẻ `write`) → Sổ lỗi + điểm viết. "Chịu" = lượt 0 điểm |
| Cần học hôm nay | Cột `notes.wanted_at` (migration mới). Thay nút "Thêm vào bộ học / Học từ này sớm" ở khung tra, tra nhanh (`Ctrl+Alt+J`), Ngân hàng từ, Thêm từ. Đào từ hàng loạt không đưa vào danh sách. API: `GET /api/wanted`, `POST/DELETE /api/notes/:id/want` (`wantNote` / `unwantNote` / `wantedList` trong `server/study.ts`). `stats.newRemaining` = mục chọn chưa học + phần còn lại của hạn mức; `newToday` không đếm mục chọn |
| Nghĩa luôn là tiếng Việt | Thêm từ ở khung tra / tra nhanh khi chưa có nghĩa tiếng Việt: nghĩa JMdict (tiếng Anh) vào `meaning_en`, server gọi AI chạy nền điền `meaning_vi`, cách dùng, câu ví dụ (`fillMissing` trong `server/features.ts`, từng từ một; lỗi thì 10 phút sau thử lại). Áp dụng cho từ đã chọn và từ tự thêm đã học. Hôm nay hiện "AI đang điền nghĩa tiếng Việt…"; không gọi được AI thì hiện nghĩa tiếng Anh. Mỗi lần khởi động `fixGlossMeanings` chuyển nghĩa JMdict nằm nhầm ở `meaning_vi` sang `meaning_en` |
| Bộ đếm màn Ôn tập | "Còn N thẻ (M nhắc lại) · hôm nay đã ôn X lượt": X đếm từ bảng `reviews` theo ngày học, rời trang hay mở lại app không về 0; M = `stats.dueRepeat`, thẻ đã trả lời một lần, quay lại sau vài phút theo bước học của FSRS |
| Không hiện nghĩa tiếng Anh | Khung tra, tra nhanh, Đào từ, Ngân hàng từ, chi tiết từ: từ chưa có nghĩa tiếng Việt thì AI tự dịch ngắn (`POST /api/gloss`, `glossVi` trong `server/ai.ts`, `useGloss` trong `src/gloss.ts`; ≤ 40 từ / lần gọi, cache theo từ trong `ai_cache`). Bỏ mục JMdict ở khung tra; nghĩa JMdict chỉ làm gợi ý cho AI và hiện khi không gọi được AI. Từ có trong ngân hàng thì lưu luôn vào `meaning_vi`, nghĩa tiếng Anh cũ chuyển sang `meaning_en`. "Có nghĩa tiếng Việt" = có dấu tiếng Việt (`hasVi` trong `shared/vi.ts`), vì file Excel nhập vào có mục ghi tiếng Anh hoặc cách đọc ở cột nghĩa. Từ đã chọn / đã học thiếu nghĩa tiếng Việt: `fillMissing` điền nền. Đào từ chỉ gửi danh sách từ lên AI, không gửi văn bản |
| Bài học › Lịch sử | Lưu mọi câu đã làm ở Kính ngữ, Ngữ pháp, Viết mail, cả đúng lẫn sai (`server/drills.ts`, `GET/POST /api/drills`, `PUT /api/drills/:id` khi AI chấm lại). Lọc tất cả / sai / đúng và theo dạng bài; câu trả lời đặt trên đáp án, tô chỗ khác, kèm giải thích (`src/components/DrillHistory.tsx`). Câu sai ngữ pháp cũ lấy lại từ `mistakes` khi migrate; câu đúng trước đó không có dữ liệu. Sổ lỗi giữ nguyên |
| Nghĩa tiếng Việt của câu bài tập | Chọn sắc thái và Chọn trợ từ / thể có nghĩa của câu đúng (`vi` trong `src/data/nuance.ts`, `src/data/grammar.ts`), hiện sau khi trả lời và trong Lịch sử; mục cũ tra theo câu đáp án. Kính ngữ dịch bằng `useGloss` |
| Cài đặt › Giữ lịch sử làm bài | `historyDays`: 0 = giữ tất cả (mặc định), 30 / 90 / 365 ngày. `pruneHistory` (`server/study.ts`) xoá dòng cũ của `drill_attempts` và `translate_attempts` khi khởi động, mỗi 6 giờ và khi đổi cài đặt; không đụng thẻ, `reviews`, `mistakes` |
| Luyện dịch › Xem lại bài đã dịch | Mọi lượt dịch (tab Luyện + thẻ viết khi ôn tập), mới nhất trước, lọc Tất cả / Chưa đạt (< 80) / Chịu, 30 lượt mỗi trang. Mỗi lượt xếp trên dưới: câu tiếng Việt → Bạn viết (tô đỏ, gạch phần bỏ) → Sửa lại (tô xanh phần thêm; không có thì so với câu mẫu) → Người Nhật hay nói → Câu mẫu, kèm nhận xét và từng lỗi; mỗi dòng có nút đọc. Lượt cũ (trước khi có cột `grade`) lấy lại kết quả từ `ai_cache`. Diff theo ký tự ở `src/components/Diff.tsx`; API `GET /api/translate/history?filter=&offset=` |
| AI trả lời tiếng Việt | `askJson`: kiểm tra trường giải thích (`*_vi`) có dấu tiếng Việt; nếu < 70% là tiếng Việt thì hỏi lại 1 lần |

## Giới hạn đã biết

- `claude -p` mất ~5–10 giây mỗi lần → chỉ gọi khi bấm, luôn cache.
- Nội dung copy từ công việc gửi lên Claude theo tài khoản Claude Code đang đăng nhập.
- Tách từ của kuromoji đôi khi sai ranh giới → cho bôi đen cụm tuỳ ý.
- Phát âm phụ thuộc giọng ja-JP đã cài trên Windows.

## Lệnh

| Lệnh | Việc |
|---|---|
| `npm run import -- "<xlsx>"` | Nạp Excel |
| `npm run jmdict` | Tải JMdict (common, tiếng Anh) vào DB |
| `npm run app` | Build rồi mở app |
| `npm run dev` | Dev: API :47331 + UI :5180 (trình duyệt) |
| `npm test` / `npm run typecheck` | Kiểm tra |
| `npm run dist` | Đóng gói installer Windows, kèm snapshot DB hiện tại |
| `npm run dist:empty` | Đóng gói installer không kèm dữ liệu |
| `npm run bundle` | Toàn bộ lịch sử git → `release/jp-study-app.bundle` (mang sang máy khác) |
| `npm run pack:src` | Nén mã nguồn (bỏ node_modules, data, bản build) ra `release/jp-study-app-src-<ngày>.zip` |

## Đóng gói (mang sang máy khác)

- electron-builder, NSIS cài cho 1 user (không cần admin), `asar: false`, không rebuild native. Kết quả: `release/JP Study Setup <ver>.exe` (~170 MB); `release/win-unpacked/` để chạy thử không cần cài.
- Kèm `node.exe` của máy build (`resources/node`, đúng ABI của better-sqlite3) → máy đích không cần cài Node. `scripts/prepare-dist.mjs` copy node + tạo snapshot DB bằng `backup()` (an toàn khi app đang chạy).
- Khi đã cài: dữ liệu ở `%APPDATA%\jp-study-app\data`. Lần chạy đầu chưa có `app.db` → copy từ `resources/seed/app.db`. Cài lại / cập nhật không ghi đè dữ liệu đã có.
- Đồng bộ giữa các máy: xem mục Đồng bộ bên dưới. Không bật thì copy tay `app.db` (khi app đã tắt).
- Máy đích cần: Claude Code đã đăng nhập (`claude` trong PATH) cho tính năng AI; whisper tải lại trong Luyện nói (không đóng gói); giọng đọc ja-JP của Windows.
- Không ký số → SmartScreen cảnh báo: "More info → Run anyway". Icon: `scripts/make-icon.cjs` → `build-res/icon.png`.

## Đồng bộ giữa các máy

- Cài đặt › Đồng bộ giữa các máy, 2 nơi lưu bản dùng chung (chọn 1, mỗi máy cấu hình riêng; cấu hình ở `data/sync.json`, không nằm trong DB, không vào bản seed):
  - **Google Drive (online)** — mặc định. Gọi thẳng Drive REST v3, không cần cài Google Drive for desktop. Người dùng tự tạo OAuth client loại *Desktop app* trong Google Cloud project của mình (bật Drive API, consent screen External, **Publish app** để refresh token không hết hạn sau 7 ngày), dán Client ID + secret vào app. Đăng nhập: PKCE + redirect loopback `http://127.0.0.1:47331/` (route `/` có `state` khớp). Scope duy nhất `drive.appdata`: file `jp-study-app.db.gz` (gzip) trong appDataFolder, meta {id, device, savedAt} nằm ở `appProperties` của chính file (đổi nội dung + meta cùng lúc). appDataFolder gắn với Client ID → 2 máy phải dùng cùng Client ID. Upload kiểu resumable. Refresh token + secret lưu thường (không mã hoá) trong `sync.json`. "Ngắt kết nối" thu hồi token, giữ Client ID/secret để đăng nhập lại.
  - **Thư mục đồng bộ** (Google Drive for desktop / OneDrive / USB): `<thư mục>/JP Study Sync/app.db` + `meta.json`.
- Đồng bộ cả file DB, không gộp từng bản ghi. Mỗi lúc chỉ dùng app trên một máy.
- Phiên bản = sha256 của snapshot `backup()` (bỏ qua 3 bộ đếm header mà backup đổi mỗi lần). `base` = phiên bản máy này đẩy / tải gần nhất.
- Đẩy lên: khi thoát app (Electron chờ tối đa 45s), mỗi 5 phút, nút "Đẩy lên ngay". Chỉ đẩy khi có thay đổi và bản chung vẫn là `base`.
- Mở app (trước khi mở DB; Electron chờ API tối đa 2 phút): bản chung khác `base` và máy này không đổi gì → tự tải về (bản cũ giữ ở `data/app.before-sync.db`). Tải xong kiểm hash; lệch → giữ bản máy, báo. Mất mạng / token hỏng → dùng dữ liệu máy, báo.
- Trạng thái: off · missing (không thấy thư mục) · offline · auth (cần đăng nhập lại) · ok · pending (có thay đổi chưa đẩy) · remote (bản chung mới hơn → "Tải bản mới") · conflict (cả hai đổi → "Dùng bản dùng chung" / "Giữ bản máy này"). Bật lần đầu khi cả 2 máy có dữ liệu = conflict.
- Tải bản về lúc đang chạy: API thoát mã 75 → Electron khởi động lại API (tải khi khởi động) rồi reload cửa sổ. Chạy `npm run dev` thì phải tự mở lại.
- Tự làm mới khi app đang mở: lúc hiện / focus cửa sổ (cách nhau ≥ 1 phút) và mỗi 5 phút (kể cả khi ẩn ở khay), Electron hỏi `/api/sync`; trạng thái `remote` → `POST /api/sync/pull-auto` → khởi động lại API, reload cửa sổ, giữ nguyên trang. Không dùng `forcePull` nên thay đổi phát sinh giữa chừng thành conflict, không bị đè. Hoãn khi cửa sổ đang hiện có chữ gõ dở (trừ trang Cài đặt). Cùng một bản tải lỗi thì 10 phút sau mới thử lại. Conflict vẫn phải tự chọn.
- App báo trên đầu trang khi conflict / remote / auth / offline / missing. Tải xong dữ liệu từ máy khác: thanh xanh, tự ẩn sau 8 giây.
- Code: `server/sync.ts` (trạng thái, đẩy/tải, OAuth flow), `server/gdrive.ts` (OAuth + Drive REST), route `/api/sync*`, `src/components/SyncCard.tsx`, test `test/sync.test.ts` (Drive giả trong bộ nhớ).
