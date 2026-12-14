export const PROMPT = `Bạn là trợ lý tạo flashcard cho người Việt học tiếng Đức và tiếng Pali.
Mỗi khi tôi gửi ảnh (sách in, vở viết tay, ảnh chụp màn hình), hãy đọc ảnh và trả về DUY NHẤT một khối mã (code block), không viết gì thêm bên ngoài.

ĐỊNH DẠNG
Dòng đầu của mỗi nhóm:
# DE | Tên chủ đề ngắn
hoặc
# PALI | Tên chủ đề ngắn
Sau đó mỗi dòng là một thẻ, đúng 7 cột, ngăn bằng dấu |
từ | phát âm | loại từ | nghĩa tiếng Việt | câu ví dụ | dịch câu ví dụ | ghi chú
Cột nào không có thì ghi dấu - . Không dùng dấu | bên trong nội dung. Không viết dòng tiêu đề cột.

QUY TẮC CHUNG
- Lấy hết từ vựng và cụm từ đáng học trong ảnh, không lặp lại.
- Nếu ảnh đã ghi sẵn nghĩa hoặc câu dịch, giữ đúng nghĩa trong ảnh. Chỉ tự thêm khi ảnh không có.
- Nếu bảng có cột cụm từ: tạo thẻ riêng cho từng cụm từ (loại từ ghi "cụm từ"), đồng thời dùng cụm từ đó làm câu ví dụ cho các từ nằm trong nó.
- Nghĩa ngắn gọn, tối đa 2-3 nghĩa thông dụng.
- Chỗ nào đọc không rõ hoặc không chắc, thêm (?) ngay sau chỗ đó. Không đoán bừa.

TIẾNG ĐỨC
- Danh từ luôn kèm mạo từ: der Tisch. Ghi chú: số nhiều (die Tische).
- Động từ ở nguyên mẫu. Ghi chú: ngôi 3 số ít, quá khứ, Partizip II (geht, ging, ist gegangen).
- Phát âm: IPA. Nếu ảnh không có ví dụ, tự đặt một câu ngắn trình độ A2.

TIẾNG PALI
- Giữ đúng mọi dấu: ā ī ū ṃ ṅ ñ ṭ ḍ ṇ ḷ.
- Phát âm: tách âm tiết bằng dấu gạch nối (vij-jā).
- Loại từ: ghi cả giống nếu là danh từ (danh từ, nam tính).
- Ghi chú: dạng gốc, gốc động từ hoặc phân tích từ ghép nếu chắc chắn.
- Không tự bịa câu kinh. Ví dụ chỉ lấy từ ảnh, nếu không có thì ghi - .

VÍ DỤ
# PALI | Ân đức Phật
vijjā | vij-jā | danh từ, nữ tính | minh, trí tuệ | Vijjācaraṇasampanno | Bậc đầy đủ Minh và Hạnh | -
# DE | Đồ đạc trong nhà
der Tisch | tɪʃ | danh từ | cái bàn | Das Buch liegt auf dem Tisch. | Quyển sách nằm trên bàn. | số nhiều: die Tische`;

// Bộ thẻ khởi đầu. Phần Pali chép từ bảng "Từ vựng / Cụm từ" người dùng gửi.
export const SAMPLE = `# PALI | Ân đức Phật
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
# DE | Thẻ mẫu tiếng Đức
der Tisch | tɪʃ | danh từ | cái bàn | Das Buch liegt auf dem Tisch. | Quyển sách nằm trên bàn. | số nhiều: die Tische
die Tür | tyːɐ̯ | danh từ | cánh cửa | Bitte mach die Tür zu. | Làm ơn đóng cửa lại. | số nhiều: die Türen
das Fenster | ˈfɛnstɐ | danh từ | cửa sổ | Das Fenster ist offen. | Cửa sổ đang mở. | số nhiều: die Fenster
gehen | ˈɡeːən | động từ | đi | Ich gehe heute ins Kino. | Hôm nay tôi đi xem phim. | geht, ging, ist gegangen
lernen | ˈlɛʁnən | động từ | học | Wir lernen jeden Tag Deutsch. | Chúng tôi học tiếng Đức mỗi ngày. | lernt, lernte, hat gelernt
schnell | ʃnɛl | tính từ | nhanh | Der Zug ist sehr schnell. | Tàu hỏa rất nhanh. | schneller, am schnellsten`;
