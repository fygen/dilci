/**
 * js/data/auzef-grammar.js - AUZEF Yabancı Dil I Hızlı Dilbilgisi Özetleri (Ünite 1–14)
 * Kaynak: İstanbul Üniversitesi AUZEF Yabancı Dil I e-Kitap (kitap.txt)
 */
(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AUZEF_GRAMMAR = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  return [
    {
      unit: 1,
      unitTitle: 'Around The World',
      term: 'vize',
      topics: [
        {
          title: '“To Be” Yardımcı Fiili (am / is / are)',
          summary: 'İsim cümlelerinde fiilin görevini “to be” yardımcı fiili (am / is / are) üstlenir. Özneye göre çekimlenir ve olumlu cümlede özneden hemen sonra gelir. Olumsuz yapmak için “not” eklenir, soru yapmak için am/is/are öznenin önüne alınır.',
          formula: 'Olumlu: I am | He/She/It is | We/You/They are\nOlumsuz: Özne + am not / isn’t / aren’t\nSoru: Am / Is / Are + Özne ... ?',
          examples: [
            { en: 'She is 21 years old.', tr: 'O 21 yaşındadır.' },
            { en: 'I am a student at Istanbul University.', tr: 'İstanbul Üniversitesi’nde öğrenciyim.' },
            { en: 'Are they married? — No, they aren’t.', tr: 'Onlar evli mi? — Hayır, değiller.' }
          ],
          tip: 'Ülkeler (Turkey, Japan, Iran) ile “from” kullanılır: I’m from Japan. Milliyetler (Turkish, Japanese, Iranian) ise tek başına kullanılır: She is Iranian.'
        }
      ]
    },
    {
      unit: 2,
      unitTitle: 'Saying Hello',
      term: 'vize',
      topics: [
        {
          title: 'Soru Sözcükleri (4N1K / Wh- Questions)',
          summary: 'Bilgi soruları What (ne), Where (nerede), How (nasıl), When (ne zaman), Who (kim), Why (neden) ve Which (hangi) ile başlar. Yardımcı fiil (am/is/are) soru sözcüğünden hemen sonra ve öznenin önünde yer alır.',
          formula: 'Soru Kelimesi + am / is / are + Özne ... ?',
          examples: [
            { en: 'What is your name?', tr: 'Adınız nedir?' },
            { en: 'Where are you from?', tr: 'Nerelisiniz?' },
            { en: 'How old are you? — I am 19 years old.', tr: 'Kaç yaşındasın? — 19 yaşındayım.' },
            { en: 'When is your English lesson?', tr: 'İngilizce dersin ne zaman?' },
            { en: 'Who is your English teacher?', tr: 'İngilizce öğretmenin kim?' }
          ],
          tip: 'Seçenek belirtilirken “Which” (hangisi) kullanılır: “Which one is yours? — The blue one.”'
        }
      ]
    },
    {
      unit: 3,
      unitTitle: 'Time & Date',
      term: 'vize',
      topics: [
        {
          title: 'Saatler, Günler, Aylar ve Sıra Sayıları',
          summary: 'Tam saatlerde “o’clock”, buçuklarda “half past”, çeyrek geçede “quarter past”, çeyrek kalada “quarter to” kullanılır. Tarihlerde sıra sayıları (1st first, 2nd second, 3rd third, 4th fourth...) tercih edilir.',
          formula: 'Saat: at + saat (at 7:30)\nGün / Tarih: on + gün/tarih (on Monday, on May 19th)\nAy / Yıl: in + ay/yıl (in April, in 2026)',
          examples: [
            { en: 'It is half past eight (8:30).', tr: 'Saat sekiz buçuk.' },
            { en: 'It is a quarter to ten (9:45).', tr: 'Saat ona çeyrek var.' },
            { en: 'My birthday is on the 12th (twelfth) of June.', tr: 'Doğum günüm 12 Haziran’da.' }
          ],
          tip: 'Dikkat edilen yazımlar: twelfth (12.), twentieth (20.), thirtieth (30.), fortieth (40.), February (Şubat), Wednesday (Çarşamba).'
        }
      ]
    },
    {
      unit: 4,
      unitTitle: 'Hobbies & Interests',
      term: 'vize',
      topics: [
        {
          title: 'Şimdiki Zaman (Present Continuous Tense)',
          summary: 'Konuşma anında devam eden eylemleri anlatmak için kullanılır. Türkçedeki “-yor” ekinin karşılığıdır. Özne + am/is/are + fiil-ing şeklinde kurulur.',
          formula: 'Olumlu: Özne + am/is/are + V-ing\nOlumsuz: Özne + am not/isn’t/aren’t + V-ing\nSoru: Am/Is/Are + Özne + V-ing?',
          examples: [
            { en: 'She is going to school.', tr: 'O okula gidiyor.' },
            { en: 'They are watching a film.', tr: 'Onlar bir film izliyorlar.' },
            { en: 'Is he recording a podcast?', tr: 'O bir podcast mi kaydediyor?' }
          ],
          tip: '“now, right now, at the moment, look!, listen!” ifadeleri şimdiki zamanın en güçlü ipuçlarıdır.'
        }
      ]
    },
    {
      unit: 5,
      unitTitle: 'Life & Learning',
      term: 'vize',
      topics: [
        {
          title: 'Like / Love / Hate + V-ing (İsim-Fiil Kullanımı)',
          summary: 'İki fiil yan yana geldiğinde ilk fiil yüklem olur; ikinci fiilin isimleşmesi için sonuna “-ing” takısı eklenir. Özellikle like, love, enjoy, hate fiillerinden sonra eylem “V-ing” biçiminde gelir.',
          formula: 'Özne + like / love / enjoy / hate + V-ing (+ nesne)',
          examples: [
            { en: 'I like playing football.', tr: 'Futbol oynamayı severim.' },
            { en: 'I like playing backgammon, but I hate doing puzzles.', tr: 'Tavla oynamayı severim ama bulmaca çözmekten nefret ederim.' }
          ],
          tip: 'Sınavlarda “He/She” öznesiyle “likes / loves / hates” (-s takısı) ve ardından gelen fiilde “-ing” ikisini birlikte kontrol edin!'
        }
      ]
    },
    {
      unit: 6,
      unitTitle: 'Daily Routines',
      term: 'vize',
      topics: [
        {
          title: 'Geniş Zaman — Olumlu Cümleler (Present Simple)',
          summary: 'Günlük rutinleri, alışkanlıkları, genel durumları ve bilimsel gerçekleri ifade eder. He / She / It öznelerinde fiil sonuna -s, -es veya -ies alır; I / You / We / They ile fiil yalın kalır.',
          formula: 'I/You/We/They + V1\nHe/She/It + V1(-s / -es / -ies)',
          examples: [
            { en: 'I drink tea every day.', tr: 'Her gün çay içerim.' },
            { en: 'She goes to school by bus.', tr: 'O okula otobüsle gider.' },
            { en: 'He wakes up at 7 o’clock.', tr: 'O saat 7’de uyanır.' }
          ],
          tip: '-o, -ch, -sh, -ss, -x ile biten fiiller “-es” (goes, watches, brushes); ünsüz+y ile bitenler “-ies” (studies, dries) alır.'
        }
      ]
    },
    {
      unit: 7,
      unitTitle: 'Daily Life',
      term: 'vize',
      topics: [
        {
          title: 'Geniş Zaman — Olumsuz Cümleler (don’t / doesn’t)',
          summary: 'Olumsuz cümle kurarken I/You/We/They ile “do not (don’t)”, He/She/It ile “does not (doesn’t)” kullanılır. Yardımcı fiil geldiğinde ana fiil yalın (V1) haline döner (-s düşer).',
          formula: 'I/You/We/They + don’t + V1\nHe/She/It + doesn’t + V1',
          examples: [
            { en: 'We do not have any bread at home.', tr: 'Evde hiç ekmeğimiz yok.' },
            { en: 'Numan doesn’t like ice cream.', tr: 'Numan dondurma sevmez.' }
          ],
          tip: '“She doesn’t likes” YANLIŞTIR! Doğrusu “She doesn’t like” (fiil yalın).'
        },
        {
          title: 'Geniş Zaman — Soru Cümleleri (Do / Does)',
          summary: 'Soru yaparken Do (I/you/we/they) veya Does (he/she/it) öznenin önüne alınır ve ana fiil daima yalın kalır.',
          formula: 'Do + I/you/we/they + V1 ?\nDoes + he/she/it + V1 ?',
          examples: [
            { en: 'Do you like music?', tr: 'Müzik sever misin?' },
            { en: 'Does Ali speak English?', tr: 'Ali İngilizce konuşur mu?' },
            { en: 'Do you often feel homesick?', tr: 'Sık sık sıla hasreti çeker misin?' }
          ],
          tip: 'Kısa cevaplar soru yardımcı fiiliyle verilir: Yes, I do. / No, she doesn’t.'
        }
      ]
    },
    {
      unit: 8,
      unitTitle: 'Lifestyles',
      term: 'final',
      topics: [
        {
          title: 'Sıklık Zarfları (Adverbs of Frequency)',
          summary: 'Bir işin ne sıklıkla yapıldığını gösterir. Geniş zamanda ana fiilden ÖNCE, “to be” (am/is/are) fiilinden ise SONRA gelir.',
          formula: 'always (%100) → usually/generally/normally → often → sometimes → occasionally → rarely/hardly ever → never (%0)',
          examples: [
            { en: 'I always eat lunch with my classmates.', tr: 'Öğle yemeğini her zaman sınıf arkadaşlarımla yerim.' },
            { en: 'He is usually tired in the evening.', tr: 'O akşamları genellikle yorgundur.' }
          ],
          tip: '“never” ve “hardly ever” cümleye zaten olumsuz anlam kattığı için ayrıca don’t/doesn’t ile birlikte kullanılmaz.'
        }
      ]
    },
    {
      unit: 9,
      unitTitle: 'In The Kitchen',
      term: 'final',
      topics: [
        {
          title: 'Sayılabilir ve Sayılamayan İsimler',
          summary: 'Sayıyla ifade edilip çoğul (-s) alabilen isimler sayılabilir (countable: 3 apples), yalnızca miktar belirten ve çoğul yapılamayan isimler sayılamayan (uncountable: water, cheese, flour) isimlerdir.',
          formula: 'Sayılabilir: a/an, many, How many, a few, some, any, a lot of, none\nSayılamayan: much, How much, a little, some, any, a lot of, none',
          examples: [
            { en: 'How many olives would you like?', tr: 'Kaç tane zeytin istersiniz?' },
            { en: 'How much goat’s cheese do you want?', tr: 'Ne kadar keçi peyniri istersiniz?' },
            { en: 'There is a little money in my pocket.', tr: 'Cebimde biraz para var.' }
          ],
          tip: '“some” olumlu cümlede (ve rica/teklif sorularında), “any” olumsuz ve soru cümlelerinde kullanılır.'
        }
      ]
    },
    {
      unit: 10,
      unitTitle: 'At The Restaurant',
      term: 'final',
      topics: [
        {
          title: 'Restoran Sipariş Kalıpları ve İfadeler',
          summary: 'Kibar sipariş verirken ve öneri isterken “I would like (I’d like)”, “Could I have...?”, “What do you recommend?” kalıpları kullanılır. Et pişme dereceleri: rare (az), medium (orta), well done (iyi pişmiş).',
          formula: 'I’d like + yiyecek/içecek\nCould we have the check/bill, please?\nDo you have any vegetarian options?',
          examples: [
            { en: 'Could I have the steak medium, please?', tr: 'Bifteği orta pişmiş alabilir miyim, lütfen?' },
            { en: 'Don’t put all your eggs in one basket.', tr: 'Tüm yumurtaları tek sepete koyma. (Deyim)' }
          ],
          tip: 'Amerikan İngilizcesinde hesap için “check”, İngiliz İngilizcesinde “bill” kullanılır.'
        }
      ]
    },
    {
      unit: 11,
      unitTitle: 'Getting There',
      term: 'final',
      topics: [
        {
          title: 'Emir Cümleleri ve Yön Tarifleri (Imperatives)',
          summary: 'Emir, talimat, uyarı ve yön tariflerinde özne (you) kullanılmadan fiilin yalın haliyle (V1) başlanır. Olumsuz emir için başına “Don’t” getirilir.',
          formula: 'Olumlu: V1 + nesne/yer\nOlumsuz: Don’t + V1 + ...',
          examples: [
            { en: 'Turn left on Istiklal Street, then go straight on.', tr: 'İstiklal Caddesi’nden sola dönün, sonra dosdoğru gidin.' },
            { en: 'Don’t speak Turkish! / Don’t worry.', tr: 'Türkçe konuşmayın! / Endişelenmeyin.' }
          ],
          tip: 'Kibarlaştırmak için “please” ekleyin veya soru kalıbı kullanın: “Could you make dinner, please?”'
        }
      ]
    },
    {
      unit: 12,
      unitTitle: 'On Location',
      term: 'final',
      topics: [
        {
          title: 'Zaman Edatları (in / on / at)',
          summary: 'AT noktasal zamanlar ve saatler için, ON günler ve belirli tarihler için, IN aylar, yıllar, mevsimler ve günün bölümleri için kullanılır.',
          formula: 'AT: at 5:00, at night, at noon, at bedtime, at the weekend (UK), at the moment\nON: on Monday, on June 26th, on Valentine’s Day, on holiday, on TV\nIN: in December, in 2018, in summer, in the morning',
          examples: [
            { en: 'We meet at 4:00 on the 26th of June.', tr: '26 Haziran’da saat 4’te buluşuyoruz.' },
            { en: 'I’m watching a film on TV.', tr: 'Televizyonda bir film izliyorum.' }
          ],
          tip: '“on TV” ve “at the bus stop” ile “in my pocket” AUZEF sınavlarının en sık çıkan edat sorularıdır!'
        },
        {
          title: 'Yer Edatları (in / on / at)',
          summary: 'AT belirli bir nokta/adres (at home, at work, at the bus stop), ON bir yüzey veya hat (on the wall, on the table), IN kapalı veya geniş alanlar (in a car, in my pocket, in the sky) için kullanılır.',
          formula: 'AT (nokta) | ON (yüzey/hat) | IN (kapalı/geniş alan)',
          examples: [
            { en: 'I’m waiting for you at the bus stop.', tr: 'Seni otobüs durağında bekliyorum.' },
            { en: 'There is a little money in my pocket.', tr: 'Cebimde biraz para var.' }
          ],
          tip: '“in the morning / afternoon / evening” ama “at night”!'
        }
      ]
    },
    {
      unit: 13,
      unitTitle: 'At Work',
      term: 'final',
      topics: [
        {
          title: 'Yetenek ve İzin: Can / Can’t',
          summary: '“Can” beceri, yetenek, olasılık, rica ve izin ifade eder. Bütün öznelerle aynı kullanılır (he/she/it’te -s almaz) ve ardından gelen fiil yalın (V1) haldedir.',
          formula: 'Olumlu: Özne + can + V1\nOlumsuz: Özne + cannot / can’t + V1\nSoru: Can + Özne + V1 ?',
          examples: [
            { en: 'I can speak English.', tr: 'İngilizce konuşabilirim.' },
            { en: 'Can she drive a bulldozer?', tr: 'O buldozer kullanabilir mi?' }
          ],
          tip: '“He can swims” YANLIŞTIR. “can” sonrasında fiil asla -s veya -ing almaz: “He can swim.”'
        },
        {
          title: 'Sıfatlar ve İsimler (Adjectives & Nouns)',
          summary: 'Sıfatlar isimleri nitelendirir ve İngilizcede isimden önce gelir (small table, spacious office). Sıfatların çoğul hali yoktur.',
          formula: 'Sıfat + İsim (a modern office, a hard-working colleague)',
          examples: [
            { en: 'It is a big and spacious office.', tr: 'Büyük ve ferah bir ofis.' }
          ],
          tip: 'Ünite 13’teki zıt anlamlı sıfat çiftleri (busy ↔ idle, lazy ↔ hard-working, brave ↔ coward, messy ↔ tidy) sınavlarda doğrudan eşleştirme olarak sorulur.'
        }
      ]
    },
    {
      unit: 14,
      unitTitle: 'Bigger & Better',
      term: 'final',
      topics: [
        {
          title: 'Karşılaştırma Sıfatları (Comparatives)',
          summary: 'İki kişi veya nesneyi kıyaslarken kısa sıfatlara “-er”, sonu “-y” ile bitenlere “-ier”, uzun/çok heceli sıfatların önüne “more” eklenir ve ardından “than” gelir.',
          formula: 'Kısa: sıfat-er + than (smaller than)\n-y ile biten: -ier + than (happier than)\nUzun: more + sıfat + than (more beautiful than)',
          examples: [
            { en: 'Office A is brighter than Office B.', tr: 'A Ofisi, B Ofisi’nden daha aydınlıktır.' },
            { en: 'Ali is happier than Alex.', tr: 'Ali, Alex’ten daha mutludur.' }
          ],
          tip: 'Düzensizler: good → better, bad → worse, far → further/farther.'
        },
        {
          title: 'Üstünlük Sıfatları (Superlatives)',
          summary: 'Üç veya daha fazla şey arasından “en” olanı belirtir. Kısa sıfatlarda “the ...-est”, -y ile bitenlerde “the ...-iest”, uzun sıfatlarda “the most ...” kullanılır.',
          formula: 'Kısa: the + sıfat-est (the tallest)\n-y ile biten: the + -iest (the happiest)\nUzun: the most + sıfat (the most beautiful)',
          examples: [
            { en: 'Ali is the happiest of all.', tr: 'Ali hepsinin en mutlusudur.' },
            { en: 'She is the best teacher in the school.', tr: 'O okuldaki en iyi öğretmendir.' }
          ],
          tip: 'Düzensizler: good → the best, bad → the worst, far → the furthest/farthest. Superlative önünde “the” olmasını kontrol edin!'
        }
      ]
    }
  ];
}));
