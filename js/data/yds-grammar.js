/**
 * js/data/yds-grammar.js - YDS & KPDS Dilbilgisi Özetleri ve 10 Soru Tipi Çözüm Stratejileri
 * AUZEF_GRAMMAR şemasıyla tam uyumlu, section etiketiyle sınav içi ipuçlarına bağlı.
 */
(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.YDS_GRAMMAR = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  return [
    {
      unit: 1,
      section: 'vocab',
      unitTitle: 'Kelime & Phrasal Verb Stratejisi',
      term: 'yds',
      topics: [
        {
          title: 'Sözcük Türü (POS) ve Eşdizimlilik (Collocation)',
          summary: 'YDS ve KPDS’de ilk 6 soru isim, sıfat, zarf, fiil ve phrasal verb bilgisini ölçer. Şıklara geçmeden önce boşluğun önüne ve arkasına bakarak sözcük türünü ve cümlenin olumlu/olumsuz yükünü (artı/eksi) belirleyin.',
          formula: 'the + [İSİM] + of | a/an + [SIFAT] + isim | yardımcı fiil + [ZARF] + fiil\nfiil + [EDAT] -> phrasal verb kalıbına dikkat',
          examples: [
            { en: 'plastic pollution has increased exponentially', tr: 'plastik kirliliği katlanarak (hızla) arttı — fiili niteleyen zarf' },
            { en: 'vulnerable to catching the disease', tr: 'hastalığa yakalanmaya savunmasız — "vulnerable to" edat ipucu' }
          ],
          tip: 'ÖSYM’nin en sık tekrarladığı eş anlamlı ailelerini (azaltmak: diminish, curtail, alleviate, mitigate; artırmak: boost, enhance, accelerate) gruplar halinde ezberleyin.'
        }
      ]
    },
    {
      unit: 2,
      section: 'grammar',
      unitTitle: 'Zamanlar (Tenses) & Zaman Uyumu',
      term: 'yds',
      topics: [
        {
          title: 'Zaman Belirteçleri ve Tense Harmony',
          summary: 'Zaman sorularında önce cümledeki net zaman ipuçlarını (by 1990, since, over the past decade, when, while) yakalayın. Temel kural: yan cümle ile ana cümle aynı zaman düzleminde (Present ↔ Present / Future veya Past ↔ Past) hareket eder.',
          formula: 'by + geçmiş zaman -> Past Perfect (had V3)\nby + gelecek zaman -> Future Perfect (will have V3)\nsince + Past Simple -> Present Perfect (have/has V3)\nover the last/past + süre -> Present Perfect (have/has V3)',
          examples: [
            { en: 'By the time the treaty was signed, emissions had already doubled.', tr: 'Anlaşma imzalandığında emisyonlar çoktan iki katına çıkmıştı.' },
            { en: 'Over the past 30 years, scientists have discovered thousands of exoplanets.', tr: 'Son 30 yılda bilim insanları binlerce ötegezegen keşfetti.' }
          ],
          tip: 'Şıklarda “Present” ile “Past” karışık bir çift görürseniz önce onu eleyin; net bir “now / today” vs “in 1950” ayrımı yoksa zaman uyumu esastır.'
        }
      ]
    },
    {
      unit: 3,
      section: 'grammar',
      unitTitle: 'Modals, Passive & Causative',
      term: 'yds',
      topics: [
        {
          title: 'Zaman Kipi Modalları ve Etken/Edilgen Ayrımı',
          summary: 'Boşluktan sonra nesne yoksa (veya by / edat geliyorsa) yapı büyük olasılıkla edilgendir (Passive: be + V3). Geçmişe dair çıkarım veya pişmanlıklarda “modal + have V3” kalıbı aranır.',
          formula: 'Active: S + modal + V1 | Passive: S + modal + be + V3\nGeçmiş çıkarım: must have V3 (kesin olmuştur) | can’t have V3 (olamaz)\nGeçmiş olasılık: may/might/could have V3 | Pişmanlık: should have V3',
          examples: [
            { en: 'The manuscript must have been written in the 14th century.', tr: 'El yazması 14. yüzyılda yazılmış olmalı.' },
            { en: 'Antibiotics should not be used to treat viral infections.', tr: 'Antibiyotikler viral enfeksiyonları tedavi etmek için kullanılmamalıdır.' }
          ],
          tip: 'Bir fiil geçişsizse (occur, happen, emerge, remain, exist, consist of) ASLA passive yapılamaz; bu şıkları doğrudan eleyin.'
        }
      ]
    },
    {
      unit: 4,
      section: 'grammar',
      unitTitle: 'Kısaltmalar (Gerund / Infinitive / Participle)',
      term: 'yds',
      topics: [
        {
          title: 'Active / Passive ve Öncelik Kısaltmaları',
          summary: 'İki fiil yan yana veya virgül sonrası kısaltma geldiğinde zaman önceliği ve etken/edilgen ilişkisini kontrol edin. Cümle başı kısaltmada örtülü özne, ana cümlenin öznesiyle aynıdır.',
          formula: 'Aynı zaman Active: V-ing | Aynı zaman Passive: V3 / being V3\nÖncelik Active: having V3 | Öncelik Passive: having been V3\nAmaç / the first / sıfat + to V1 (to have V3 = geçmiş)',
          examples: [
            { en: 'Having established its credibility, the journal attracted top scholars.', tr: 'Güvenilirliğini tesis ettikten sonra dergi en iyi akademisyenleri çekti.' },
            { en: 'Substances known to cause allergies must be labeled.', tr: 'Alerjiye yol açtığı bilinen maddeler etiketlenmelidir.' }
          ],
          tip: '“with + isim + V-ing / V3” yapısı YDS’de çok sık sorulur: isim işi yapıyorsa V-ing, etkileniyorsa V3 seçin.'
        }
      ]
    },
    {
      unit: 5,
      section: 'grammar',
      unitTitle: 'Bağlaçlar (Conjunctions & Transitions)',
      term: 'yds',
      topics: [
        {
          title: 'Anlam İlişkisi ve Yapısal Uyum (Cümle vs İsim)',
          summary: 'Bağlaç sorularını iki adımda çözün: (1) Gramer elemesi: arkasından tam cümle mi (SVO) yoksa isim/V-ing mi geliyor? (2) Anlam elemesi: zıtlık, sebep-sonuç, koşul, ekleme veya benzetme.',
          formula: 'Zıtlık (Cümle): although, even though, whereas, while\nZıtlık (İsim): despite, in spite of, regardless of\nSebep (Cümle): because, since, as, now that | (İsim): due to, owing to, thanks to\nSonuç (Zarf): therefore, thus, hence, consequently',
          examples: [
            { en: 'Despite its small population, the nation leads in renewable energy.', tr: 'Küçük nüfusuna rağmen ülke yenilenebilir enerjide öncüdür.' },
            { en: 'Policies will fail unless individuals adopt sustainable habits.', tr: 'Bireyler sürdürülebilir alışkanlıklar edinmedikçe politikalar başarısız olur.' }
          ],
          tip: 'Şıklarda birbirinin birebir gramer ve anlam eşi olan iki bağlaç (ör. because ve since; although ve even though) varsa ikisi de genelde elenir.'
        }
      ]
    },
    {
      unit: 6,
      section: 'grammar',
      unitTitle: 'Edatlar (Prepositions)',
      term: 'yds',
      topics: [
        {
          title: 'Sık Çıkan Edat Kalıpları',
          summary: 'İkili edat sorularında en ayırt edici olan boşluğu (genellikle isim, fiil veya sıfatın sabit edatını) önce çözün; şıkların yarısı tek hamlede elenir.',
          formula: 'for / to / of / with / in / by / from / on\nSabit kalıplar: impact ON, access TO, depend ON, result IN/FROM, cope WITH, contribute TO',
          examples: [
            { en: 'Exposure to UV light leads to premature skin ageing.', tr: 'UV ışığına maruz kalmak erken cilt yaşlanmasına yol açar.' },
            { en: 'Researchers are divided on the effectiveness of the vaccine.', tr: 'Araştırmacılar aşının etkinliği konusunda ikiye bölünmüş durumda.' }
          ],
          tip: '“between A and B”, “from A to B”, “both A and B”, “neither A nor B”, “not only A but also B” ikililerini görünce mutlaka eşini arayın.'
        }
      ]
    },
    {
      unit: 7,
      section: 'cloze',
      unitTitle: 'Cloze Test Stratejisi',
      term: 'yds',
      topics: [
        {
          title: 'Metin Bütünlüğü ve Çevresel Bağlam',
          summary: 'Cloze Test’te her zaman tüm paragrafı baştan sona bir kez okuyun. 5 sorunun dağılımı genelde 1 kelime/phrasal verb, 1 tense/modal/kısaltma, 1 bağlaç, 1–2 edat şeklindedir.',
          formula: '1) Paragrafı hızlı oku (zaman + konu)\n2) Boşluktan önceki ve sonraki tam cümleyi birlikte incele\n3) Bağlaç sorularında önceki cümle ile artı/eksi ilişkisi kur',
          examples: [
            { en: 'In 1990 it was introduced into psychology... (Passages anchor tense)', tr: 'Tarih belirtildiğinde paragrafın ana zaman ekseni geçmiş olur.' }
          ],
          tip: 'Edat boşluğu için sağındaki kelimeye, bağlaç boşluğu için ise kendinden önceki cümleye bakmak zaman kazandırır.'
        }
      ]
    },
    {
      unit: 8,
      section: 'sentence',
      unitTitle: 'Cümle Tamamlama Stratejisi',
      term: 'yds',
      topics: [
        {
          title: 'Özne, Zaman ve Referans Takibi',
          summary: 'Verilen yarım cümledeki bağlacı, zamanı ve zamir/isim referanslarını (they, this, such, its) belirleyin. Doğru şık her zaman anlam + gramer + zamir uyumu sağlar.',
          formula: 'Zıtlık bağlacı (+ / -) | Sebep-sonuç (+ / + veya - / -)\nReferans kontrolü: tekil/çoğul isim <-> it/they/these',
          examples: [
            { en: 'Although renewable costs have dropped sharply, storage remains a major hurdle.', tr: 'Yenilenebilir maliyetleri keskin düşmesine rağmen depolama büyük bir engel olmayı sürdürüyor.' }
          ],
          tip: 'Şıklardaki bağlacın yarattığı anlam yönünü mutlaka test edin; çoğu çeldirici aynı konuyu işler ama zıtlık yerine paralellik kurar.'
        }
      ]
    },
    {
      unit: 9,
      section: 'translation',
      unitTitle: 'Çeviri Soruları Stratejisi',
      term: 'yds',
      topics: [
        {
          title: 'Ana Fiil + Özne + Bağlaç Eşleştirmesi',
          summary: 'Çeviri sorularını baştan sona çevirmek yerine önce Türkçe/İngilizce cümlenin ANA YÜKLEMİNİ ve ana öznesini bulun. 5 şıktan 3’ü yüklem zamanı, etken/edilgen çatı veya bağlaç kaymasından elenir.',
          formula: '1) Ana yüklem (zaman + modal + çatı)\n2) Özne bloğu\n3) Bağlaç (rağmen/için/olsa da) & niteleyiciler (sadece, neredeyse, en)',
          examples: [
            { en: 'have been shown to induce -> tetiklediği gösterilmiştir', tr: 'Present Perfect Passive = -dığı gösterilmiştir' }
          ],
          tip: 'Soru kökündeki kesinlik/derece ifadelerini (significantly, rarely, only, almost, potentially) şıkta birebir kontrol edin.'
        }
      ]
    },
    {
      unit: 10,
      section: 'reading',
      unitTitle: 'Okuma / Paragraf Stratejisi',
      term: 'yds',
      topics: [
        {
          title: 'Önce Soru Kökleri, Sonra Hedefli Tarama',
          summary: 'Paragrafı okumadan önce soru köklerini (detay, çıkarım, ana fikir, başlık) hızlıca gözden geçirin. Kesinlik bildiren aşırı şıklar (only, all, never, always, completely) çoğunlukla yanlıştır.',
          formula: 'Ana fikir sorusu -> İlk & son cümle\nDetay sorusu -> Anahtar kelime (tarih/özel isim) taraması\nÇıkarım -> Parçada söylenenin doğrudan eş anlamlısı (paraphrase)',
          examples: [
            { en: 'It is clearly stated / According to the passage -> Doğrudan metinden eşleşme', tr: 'Metin dışı yorum ve abartı içeren şıkları eleyin.' }
          ],
          tip: '“may, can, likely, suggest, partly” gibi yumuşak (hedged) ifadeler akademik metinlerde doğru cevaba çok daha yakındır.'
        }
      ]
    },
    {
      unit: 11,
      section: 'dialogue',
      unitTitle: 'Diyalog & Durum Soruları Stratejisi',
      term: 'yds',
      topics: [
        {
          title: 'Boşluktan Sonraki Tepkiyi Okuyun',
          summary: 'Diyalog sorularında asıl kilit ipucu çoğu zaman boşluktan SONRA gelen cümlededir (Evet/Hayır, itiraz, onay, neden sorma). Konuşma tonunu (resmi/günlük) koruyun.',
          formula: 'Boşluk sonrası "Yes, exactly" -> Olumlu iddia / tahmin\n"Not really / Actually" -> Düzeltme / zıtlık\n"Because..." -> Why / sebep sorusu',
          examples: [
            { en: 'A: ...? — B: Actually, recent data suggests otherwise.', tr: 'B şıkkındaki "Actually... otherwise" A’nın tam tersi bir iddiada bulunduğunu gösterir.' }
          ],
          tip: 'Durum (KPDS) sorularında verilen rol, duygu ve hedefi (kibar uyarı, teselli, reddetme, öneri) karşılamayan şıkları hemen eleyin.'
        }
      ]
    },
    {
      unit: 12,
      section: 'restatement',
      unitTitle: 'Yakın Anlam, Paragraf Tamamlama & Anlam Bütünlüğü',
      term: 'yds',
      topics: [
        {
          title: 'Eş Anlamlı Yeniden Yazım & Akış Testi',
          summary: 'Yakın anlam (restatement) sorularında orijinal cümledeki tüm anlam öğeleri (neden, zıtlık, miktar, olasılık) eksiksiz korunmalıdır. Paragraf tamamlama ve anlam bütünlüğünde ise zamir takibi (this, these, such, it) ve konu sürekliliği esastır.',
          formula: 'Anlam bütünlüğü: (I)-(II)-(III) ortak konu + özne ekseni\nBir cümle konu kapsamını (genel -> dar) aniden değiştiriyor veya zamirini koparıyorsa cevap odur.',
          examples: [
            { en: 'hardly any -> almost no / very few | due to -> stem from / result from', tr: 'Yakın anlam eşleştirmesinde kesinlik derecesini mutlaka kontrol edin.' }
          ],
          tip: 'Paragraf tamamlamada boşluktan hemen önceki ve sonraki cümlenin ortak anahtar kelimelerini köprü gibi birbirine bağlayın.'
        }
      ]
    }
  ];
}));
