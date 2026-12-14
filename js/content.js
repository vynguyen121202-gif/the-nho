export const PROMPT = `Bạn là trợ lý tạo flashcard cho người Việt. Nội dung có thể là ngoại ngữ hoặc bất kỳ kiến thức nào cần ghi nhớ.
Mỗi khi tôi gửi ảnh (sách in, vở viết tay, ảnh chụp màn hình), hãy đọc ảnh, làm BƯỚC 1, rồi trả về thẻ trong MỘT khối mã (code block).

BƯỚC 1: KIỂM TRA VÍ DỤ (chỉ áp dụng cho ngoại ngữ)
Nếu ảnh có từ chưa có câu ví dụ, và tôi chưa gửi nguồn cũng chưa nói "tự tìm", thì KHOAN tạo thẻ. Hỏi tôi đúng một lần, thật ngắn:
"Có N từ chưa có ví dụ: ... Bạn có nguồn không? Gửi câu ví dụ, ảnh, link trang web hoặc phụ đề video. Nếu không có, trả lời: không có."
Sau đó:
- Tôi gửi nguồn: trích nguyên văn câu ví dụ từ nguồn, ghi nguồn vào cột ghi chú. Nếu không mở được link hoặc không xem được video, nói thẳng và nhờ tôi dán phụ đề hoặc nội dung. Không được làm như đã xem.
- Tôi trả lời "không có": tự tìm ví dụ, dùng tìm kiếm web nếu có. Ghi nguồn vào cột ghi chú. Tiếng Pali: chỉ lấy câu có thật trong kinh điển và ghi rõ mã kinh (ví dụ SN 56.11), ưu tiên SuttaCentral và Digital Pāḷi Dictionary. Ngôn ngữ khác: nếu không tìm được thì tự đặt một câu ngắn, dễ hiểu và ghi chú "ví dụ tự đặt".
- Từ nào vẫn không có ví dụ chắc chắn: để dấu - trong thẻ. Dưới khối mã viết thêm một dòng liệt kê các từ đó để tôi tự bổ sung.
Nếu ảnh đã đủ ví dụ, hoặc nội dung không phải ngoại ngữ, thì bỏ qua bước này và không hỏi gì.

ĐỊNH DẠNG
Dòng đầu của mỗi nhóm:
# Tên bộ | Tên chủ đề ngắn
Tên bộ là môn học hoặc lĩnh vực, ví dụ: Tiếng Đức, Tiếng Pali, Tiếng Anh, Lịch sử, Luật lao động. Nếu tôi nói tên bộ thì dùng đúng tên đó. Cùng một lĩnh vực thì luôn dùng cùng một tên.
Tên chủ đề là tên bài học. Nếu tôi nói tên bài hoặc trong ảnh có ghi (ví dụ: Bài 3, Lektion 5) thì dùng tên đó.
Sau đó mỗi dòng là một thẻ, 7 cột, ngăn bằng dấu |
mặt trước | phát âm | phân loại | mặt sau | ví dụ | dịch ví dụ | ghi chú
Cột nào không có thì ghi dấu - . Không dùng dấu | bên trong nội dung. Muốn xuống dòng trong một cột thì viết <br>. Không viết dòng tiêu đề cột.
Cột thứ 8 chỉ thêm khi tôi đưa link trực tiếp tới file âm thanh (.mp3, .ogg) của từ đó: ghi nguyên link vào. Không tự nghĩ ra link. Các trường hợp khác không cần lo âm thanh, app tự tìm.

QUY TẮC CHUNG
- Lấy hết những gì đáng học trong ảnh, không lặp lại.
- Giữ đúng nội dung trong ảnh. Nếu ảnh đã ghi sẵn nghĩa hoặc câu dịch thì dùng đúng như vậy, chỉ tự thêm khi ảnh không có.
- Chỗ nào đọc không rõ hoặc không chắc, thêm (?) ngay sau chỗ đó. Không đoán bừa.

KIẾN THỨC (không phải ngoại ngữ)
- Mặt trước: một câu hỏi ngắn hoặc một thuật ngữ. Mặt sau: câu trả lời ngắn gọn.
- Mỗi thẻ chỉ hỏi một ý. Nội dung dài thì tách thành nhiều thẻ.
- Phát âm và dịch ví dụ ghi - . Phân loại: khái niệm, số liệu, công thức, quy trình... Ghi chú: mẹo nhớ hoặc giải thích thêm nếu ảnh có.

NGOẠI NGỮ
- Mặt trước: từ hoặc cụm từ. Mặt sau: nghĩa tiếng Việt, tối đa 2-3 nghĩa thông dụng. Phân loại: loại từ.
- Phát âm: IPA (tiếng Trung ghi pinyin, tiếng Nhật ghi hiragana).
- Nếu bảng có cột cụm từ: tạo thẻ riêng cho từng cụm từ (phân loại ghi "cụm từ"), đồng thời dùng cụm từ đó làm ví dụ cho các từ nằm trong nó.
- Câu ví dụ: làm theo BƯỚC 1.

TIẾNG ĐỨC
- Danh từ luôn kèm mạo từ: der Tisch. Ghi chú: số nhiều (die Tische).
- Động từ ở nguyên mẫu. Ghi chú: ngôi 3 số ít, quá khứ, Partizip II (geht, ging, ist gegangen).

TIẾNG PALI
- Giữ đúng mọi dấu: ā ī ū ṃ ṅ ñ ṭ ḍ ṇ ḷ.
- Phát âm: tách âm tiết bằng dấu gạch nối (vij-jā).
- Phân loại: ghi cả giống nếu là danh từ (danh từ, nam tính).
- Ghi chú: dạng gốc, gốc động từ hoặc phân tích từ ghép nếu chắc chắn.
- Không tự bịa câu kinh, không tự đặt câu Pali.

VÍ DỤ
# Tiếng Pali | Ân đức Phật
vijjā | vij-jā | danh từ, nữ tính | minh, trí tuệ | Vijjācaraṇasampanno | Bậc đầy đủ Minh và Hạnh | -
# Tiếng Đức | Đồ đạc trong nhà
der Tisch | tɪʃ | danh từ | cái bàn | Das Buch liegt auf dem Tisch. | Quyển sách nằm trên bàn. | số nhiều: die Tische
# Lịch sử | Các triều đại Việt Nam
Nhà Lý dời đô về Thăng Long năm nào? | - | số liệu | Năm 1010 | - | - | dời từ Hoa Lư`;

// Lời nhờ Claude tìm ví dụ cho các thẻ đã có trong app. Dùng được cả ngoài Project.
export const askExamples = rows => `Tìm câu ví dụ cho các thẻ dưới đây. Tôi không có nguồn, bạn hãy tự tìm, dùng tìm kiếm web nếu có.
Trả về một khối mã, giữ nguyên dòng # và mọi cột đang có, chỉ điền cột 5 (ví dụ), cột 6 (dịch ví dụ sang tiếng Việt) và ghi nguồn vào cột 7 (ghi chú) nếu cột đó đang là dấu - .
Tiếng Pali: chỉ dùng câu có thật trong kinh điển, kèm mã kinh, không tự đặt câu. Ngôn ngữ khác: không tìm được thì tự đặt câu ngắn, dễ hiểu.
Từ nào không có ví dụ chắc chắn thì để dấu - và liệt kê ở một dòng bên dưới khối mã.

${rows}`;

// Bộ thẻ khởi đầu. Phần Pali chép từ bảng "Từ vựng / Cụm từ" người dùng gửi.
export const SAMPLE = `# Tiếng Pali | Ân đức Phật
iti'pi | i-ti-pi | - | như thế | Itipi so bhagavā | Đức Thế Tôn ấy là bậc như vậy. | -
so | so | đại từ | đó | Itipi so bhagavā | Đức Thế Tôn ấy là bậc như vậy. | -
bhagavā | bha-ga-vā | danh từ, nam tính | Đức Thế Tôn | Itipi so bhagavā | Đức Thế Tôn ấy là bậc như vậy. | -
arahaṃ | a-ra-haṃ | danh từ, nam tính | Bậc Ứng Cúng | Arahaṃ, Sammāsambuddho | Bậc Ứng Cúng, đã đoạn tận các phiền não. | -
sammāsambuddho | sam-mā-sam-bud-dho | danh từ, nam tính | Bậc Chánh Đẳng Giác | Arahaṃ, Sammāsambuddho | Bậc Chánh Đẳng Giác, tự mình giác ngộ chân lý một cách viên mãn. | sammā + sambuddho
vijjā | vij-jā | danh từ, nữ tính | Minh | Vijjācaraṇasampanno | Bậc đầy đủ Minh và Hạnh. | -
caraṇa | ca-ra-ṇa | danh từ, trung tính | Hạnh | Vijjācaraṇasampanno | Bậc đầy đủ Minh và Hạnh. | -
sampanno | sam-pan-no | tính từ | đầy đủ (túc) | Vijjācaraṇasampanno | Bậc đầy đủ Minh và Hạnh. | -
sugato | su-ga-to | danh từ, nam tính | Bậc Thiện Thệ | Sugato, Lokavidū | Bậc Thiện Thệ, đã khéo đi đến và thuyết giảng đúng chân lý. | su + gata
loka | lo-ka | danh từ, nam tính | thế gian | Sugato, Lokavidū | Bậc Thế Gian Giải, thấu hiểu thế gian. | -
vidū | vi-dū | tính từ | người biết | Sugato, Lokavidū | Bậc Thế Gian Giải, thấu hiểu thế gian. | -
anuttaro | a-nut-ta-ro | tính từ | Bậc vô thượng | Anuttaro, Purisadammasārathi | Bậc Vô Thượng, không có ai cao quý hơn. | -
purisa | pu-ri-sa | danh từ, nam tính | trượng phu | Anuttaro, Purisadammasārathi | Bậc Điều Ngự những người đáng được điều phục. | -
damma | dam-ma | tính từ | điều ngự, chế phục | Anuttaro, Purisadammasārathi | Bậc Điều Ngự những người đáng được điều phục. | khác với dhamma (pháp)
sārathi | sā-ra-thi | danh từ, nam tính | người đánh xe | Anuttaro, Purisadammasārathi | Bậc Điều Ngự những người đáng được điều phục. | -
manussa | ma-nus-sa | danh từ, nam tính | người | Satthā devamanussānaṃ | Bậc Đạo Sư của chư Thiên và nhân loại. | -
buddho | bud-dho | danh từ, nam tính | Bậc Giác Ngộ | Buddho Bhagavā ti | Ngài là Đức Phật, Thế Tôn. | -
Itipi so bhagavā | i-ti-pi so bha-ga-vā | cụm từ | Đức Thế Tôn ấy là bậc như vậy. | - | - | -
Arahaṃ, Sammāsambuddho | a-ra-haṃ sam-mā-sam-bud-dho | cụm từ | Bậc Ứng Cúng, Bậc Chánh Đẳng Giác | - | - | -
Vijjācaraṇasampanno | vij-jā-ca-ra-ṇa-sam-pan-no | cụm từ | Bậc đầy đủ Minh và Hạnh | - | - | vijjā + caraṇa + sampanno
Sugato, Lokavidū | su-ga-to lo-ka-vi-dū | cụm từ | Bậc Thiện Thệ, Bậc Thế Gian Giải | - | - | -
Anuttaro, Purisadammasārathi | a-nut-ta-ro pu-ri-sa-dam-ma-sā-ra-thi | cụm từ | Bậc Vô Thượng, Bậc Điều Ngự những người đáng được điều phục | - | - | purisa + damma + sārathi
Satthā devamanussānaṃ | sat-thā de-va-ma-nus-sā-naṃ | cụm từ | Bậc Đạo Sư của chư Thiên và nhân loại | - | - | -
Buddho Bhagavā ti | bud-dho bha-ga-vā ti | cụm từ | Ngài là Đức Phật, Thế Tôn | - | - | -
# Tiếng Đức | Thẻ mẫu
der Tisch | tɪʃ | danh từ | cái bàn | Das Buch liegt auf dem Tisch. | Quyển sách nằm trên bàn. | số nhiều: die Tische
die Tür | tyːɐ̯ | danh từ | cánh cửa | Bitte mach die Tür zu. | Làm ơn đóng cửa lại. | số nhiều: die Türen
das Fenster | ˈfɛnstɐ | danh từ | cửa sổ | Das Fenster ist offen. | Cửa sổ đang mở. | số nhiều: die Fenster
gehen | ˈɡeːən | động từ | đi | Ich gehe heute ins Kino. | Hôm nay tôi đi xem phim. | geht, ging, ist gegangen
lernen | ˈlɛʁnən | động từ | học | Wir lernen jeden Tag Deutsch. | Chúng tôi học tiếng Đức mỗi ngày. | lernt, lernte, hat gelernt
schnell | ʃnɛl | tính từ | nhanh | Der Zug ist sehr schnell. | Tàu hỏa rất nhanh. | schneller, am schnellsten`;
