#!/usr/bin/env python3
"""
scripts/extract_yds_kpds.py
Coordinate-based ÖSYM PDF extraction pipeline for Dilci V2 (YDS 2013-2026 & KPDS 2006-2012).

Modes:
  python3 scripts/extract_yds_kpds.py --dump        # Parse all PDFs -> /tmp/yds_extract/ (for inspection, keys, dictionary)
  python3 scripts/extract_yds_kpds.py --build       # Build js/data/{yds,kpds}-{words,exam}.js
  python3 scripts/extract_yds_kpds.py --verify      # Verify generated JS data integrity
"""
import argparse
import hashlib
import json
import math
import os
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PDF_DIR = os.path.join(ROOT, 'assets', 'yds')
SCRIPTS_DIR = os.path.join(ROOT, 'scripts')
DATA_DIR = os.path.join(ROOT, 'js', 'data')
DUMP_DIR = '/tmp/yds_extract'
KPDS_KEYS_PATH = os.path.join(SCRIPTS_DIR, 'kpds_2006_2008_keys.json')
TR_DICT_PATH = os.path.join(SCRIPTS_DIR, 'yds_tr_dictionary.json')

# Canonical filename metadata overrides to ensure crisp, uniform labels
SKIP_EXACT_FILES = {
    'IngilizceYDSSONBAHAR14092015.pdf',  # 10% subset already fully inside yds_2015.pdf
    'kpds_2011_ilkbahar.pdf',            # corrupt font encoding (unreadable without OCR)
}

# Explicit canonical metadata: filename -> dict
EXAM_META = {
    # Full YDS (2013-2021)
    '2013YDS.pdf': {'dataset': 'yds', 'examId': '2013-yds-1', 'title': '2013 YDS İlkbahar', 'date': '7 Nisan 2013', 'year': 2013, 'term': 'spring', 'sample': False},
    '2013_YDS_SONBAHAR_INGILIZCE.pdf': {'dataset': 'yds', 'examId': '2013-yds-2', 'title': '2013 YDS Sonbahar', 'date': '1 Eylül 2013', 'year': 2013, 'term': 'fall', 'sample': False},
    '2014_YDS_ILKBAHAR_INGILIZCE.pdf': {'dataset': 'yds', 'examId': '2014-yds-1', 'title': '2014 YDS İlkbahar', 'date': '6 Nisan 2014', 'year': 2014, 'term': 'spring', 'sample': False},
    '2014_YDS_SONBAHAR_INGILIZCE.pdf': {'dataset': 'yds', 'examId': '2014-yds-2', 'title': '2014 YDS Sonbahar', 'date': '7 Eylül 2014', 'year': 2014, 'term': 'fall', 'sample': False},
    '2015_YDS_ILKBAHAR_INGILIZCE (1).pdf': {'dataset': 'yds', 'examId': '2015-yds-1', 'title': '2015 YDS İlkbahar', 'date': '5 Nisan 2015', 'year': 2015, 'term': 'spring', 'sample': False},
    'yds_2015.pdf': {'dataset': 'yds', 'examId': '2015-yds-2', 'title': '2015 YDS Sonbahar', 'date': '13 Eylül 2015', 'year': 2015, 'term': 'fall', 'sample': False},
    '2016_YDS_ILKBAHAR_INGILIZCE.pdf': {'dataset': 'yds', 'examId': '2016-yds-1', 'title': '2016 YDS İlkbahar', 'date': '27 Mart 2016', 'year': 2016, 'term': 'spring', 'sample': False},
    '2016_YDS_Sonbahar_Ingilizce.pdf': {'dataset': 'yds', 'examId': '2016-yds-2', 'title': '2016 YDS Sonbahar', 'date': '4 Eylül 2016', 'year': 2016, 'term': 'fall', 'sample': False},
    '2017_YDS_Ilkbahar_Ingilizce.pdf': {'dataset': 'yds', 'examId': '2017-yds-1', 'title': '2017 YDS İlkbahar', 'date': '2 Nisan 2017', 'year': 2017, 'term': 'spring', 'sample': False},
    '2017_YDS_Sonbahar_Ingilizce.pdf': {'dataset': 'yds', 'examId': '2017-yds-2', 'title': '2017 YDS Sonbahar', 'date': '17 Eylül 2017', 'year': 2017, 'term': 'fall', 'sample': False},
    'ING24072018.pdf': {'dataset': 'yds', 'examId': '2018-yds-1', 'title': '2018 YDS İlkbahar', 'date': '1 Nisan 2018', 'year': 2018, 'term': 'spring', 'sample': False},
    'yds_sonbahar_ingilizce12112019.pdf': {'dataset': 'yds', 'examId': '2018-yds-2', 'title': '2018 YDS Sonbahar', 'date': '9 Eylül 2018', 'year': 2018, 'term': 'fall', 'sample': False},
    'yds3_ingilizce12112019.pdf': {'dataset': 'yds', 'examId': '2018-yds-3', 'title': '2018 YDS/3', 'date': '2 Aralık 2018', 'year': 2018, 'term': '3', 'sample': False},
    'YDS1_ingilizce.pdf': {'dataset': 'yds', 'examId': '2019-yds-1', 'title': '2019 YDS/1', 'date': '24 Mart 2019', 'year': 2019, 'term': '1', 'sample': False},
    'YDS2_ingilizce.pdf': {'dataset': 'yds', 'examId': '2019-yds-2', 'title': '2019 YDS/2', 'date': '8 Eylül 2019', 'year': 2019, 'term': '2', 'sample': False},
    'YDS1_ingilizce (1).pdf': {'dataset': 'yds', 'examId': '2020-yds-1', 'title': '2020 YDS/1', 'date': '27 Eylül 2020', 'year': 2020, 'term': '1', 'sample': False},
    'YDS1_ingilizce (2).pdf': {'dataset': 'yds', 'examId': '2021-yds-1', 'title': '2021 YDS/1', 'date': '18 Nisan 2021', 'year': 2021, 'term': '1', 'sample': False},
    # 10% YDS booklets (2019-2026)
    'internetkitapcik02122019.pdf': {'dataset': 'yds', 'examId': '2019-yds-3', 'title': '2019 YDS/3 (%10)', 'date': '1 Aralık 2019', 'year': 2019, 'term': '3', 'sample': True},
    'yds1_ingilizce_tsk_10042022.pdf': {'dataset': 'yds', 'examId': '2022-yds-1', 'title': '2022 YDS/1 (%10)', 'date': '10 Nisan 2022', 'year': 2022, 'term': '1', 'sample': True},
    'ingilizce_tsk_23102022.pdf': {'dataset': 'yds', 'examId': '2022-yds-2', 'title': '2022 YDS/2 (%10)', 'date': '23 Ekim 2022', 'year': 2022, 'term': '2', 'sample': True},
    'ingilizce09042023.pdf': {'dataset': 'yds', 'examId': '2023-yds-1', 'title': '2023 YDS/1 (%10)', 'date': '9 Nisan 2023', 'year': 2023, 'term': '1', 'sample': True},
    'ingilizce_tsk_22102023.pdf': {'dataset': 'yds', 'examId': '2023-yds-2', 'title': '2023 YDS/2 (%10)', 'date': '22 Ekim 2023', 'year': 2023, 'term': '2', 'sample': True},
    'ingilizce_tskpd03112024.pdf': {'dataset': 'yds', 'examId': '2024-yds-2', 'title': '2024 YDS/2 (%10)', 'date': '3 Kasım 2024', 'year': 2024, 'term': '2', 'sample': True},
    'ing_yd1d09032025.pdf': {'dataset': 'yds', 'examId': '2025-yds-1', 'title': '2025 YDS/1 (%10)', 'date': '9 Mart 2025', 'year': 2025, 'term': '1', 'sample': True},
    'yds_ing_kitapcik05072025.pdf': {'dataset': 'yds', 'examId': '2025-yds-tem', 'title': '2025 YDS Temmuz (%10)', 'date': '5 Temmuz 2025', 'year': 2025, 'term': 'tem', 'sample': True},
    'ingilizce_yd2d16112025.pdf': {'dataset': 'yds', 'examId': '2025-yds-2', 'title': '2025 YDS/2 (%10)', 'date': '16 Kasım 2025', 'year': 2025, 'term': '2', 'sample': True},
    'ngilizce-testi-ve-cevap-anahtari-10-o0p9zw-22132045.pdf': {'dataset': 'yds', 'examId': '2026-yds-2', 'title': '2026 YDS/2 (%10)', 'date': '22 Kasım 2026', 'year': 2026, 'term': '2', 'sample': True},
    # Full KPDS (2006-2012)
    'kpds_2006_ilkbahar.pdf': {'dataset': 'kpds', 'examId': '2006-kpds-1', 'title': '2006 KPDS İlkbahar', 'date': 'Mayıs 2006', 'year': 2006, 'term': 'spring', 'sample': False},
    'kpds_2006_sonbahar.pdf': {'dataset': 'kpds', 'examId': '2006-kpds-2', 'title': '2006 KPDS Sonbahar', 'date': 'Kasım 2006', 'year': 2006, 'term': 'fall', 'sample': False},
    'kpds_2007_ilkbahar.pdf': {'dataset': 'kpds', 'examId': '2007-kpds-1', 'title': '2007 KPDS İlkbahar', 'date': 'Mayıs 2007', 'year': 2007, 'term': 'spring', 'sample': False},
    'kpds_2007_sonbahar.pdf': {'dataset': 'kpds', 'examId': '2007-kpds-2', 'title': '2007 KPDS Sonbahar', 'date': 'Kasım 2007', 'year': 2007, 'term': 'fall', 'sample': False},
    'kpds_2008_ilkbahar.pdf': {'dataset': 'kpds', 'examId': '2008-kpds-1', 'title': '2008 KPDS İlkbahar', 'date': 'Mayıs 2008', 'year': 2008, 'term': 'spring', 'sample': False},
    'kpds_2008_sonbahar.pdf': {'dataset': 'kpds', 'examId': '2008-kpds-2', 'title': '2008 KPDS Sonbahar', 'date': 'Kasım 2008', 'year': 2008, 'term': 'fall', 'sample': False},
    'kpds_2009_ilkbahar.pdf': {'dataset': 'kpds', 'examId': '2009-kpds-1', 'title': '2009 KPDS İlkbahar', 'date': '3 Mayıs 2009', 'year': 2009, 'term': 'spring', 'sample': False},
    'kpds_2009_sonbahar.pdf': {'dataset': 'kpds', 'examId': '2009-kpds-2', 'title': '2009 KPDS Sonbahar', 'date': '22 Kasım 2009', 'year': 2009, 'term': 'fall', 'sample': False},
    'kpds_2010.pdf': {'dataset': 'kpds', 'examId': '2010-kpds-1', 'title': '2010 KPDS İlkbahar', 'date': '2 Mayıs 2010', 'year': 2010, 'term': 'spring', 'sample': False},
    'kps_2010_sonbahar.pdf': {'dataset': 'kpds', 'examId': '2010-kpds-2', 'title': '2010 KPDS Sonbahar', 'date': '5 Aralık 2010', 'year': 2010, 'term': 'fall', 'sample': False},
    'kpds_2012_ilkbahar.pdf': {'dataset': 'kpds', 'examId': '2012-kpds-1', 'title': '2012 KPDS İlkbahar', 'date': '20 Mayıs 2012', 'year': 2012, 'term': 'spring', 'sample': False},
    'kpds_2012_sonbahar.pdf': {'dataset': 'kpds', 'examId': '2012-kpds-2', 'title': '2012 KPDS Sonbahar', 'date': '18 Kasım 2012', 'year': 2012, 'term': 'fall', 'sample': False},
}

# Watermark fragments injected vertically/diagonally by ÖSYM in 2019-2026 PDFs
WATERMARK_WORDS = {
    'Ö', 'S', 'Y', 'M', 'SY', 'YM', 'ÖS',
    'Bu', 'so', 'ru', 'l', 'ar', 'ın', 'te', 'hi', 'lif', 'çb', 'ha', 'ir', 'k', 'ki', 'şi',
    'ur', 'um', '’', 've', 'ya', 'ku', 'lu', 'ş', 'ta', 'ra', 'fın', 'da', 'n', 'lla', 'nı',
    'la', 'm', 'az', '.', 'olm', 'ız', 'ak', 's', ',k', '’ni', 'zıl', 'zn', 'i', 'ye', 'ait',
    'tir.', 'So', 'fın', 'da', 'ya', 'ı', 'ÖSYM',
}

FOOTER_PATTERNS = [
    re.compile(r'go\s+on\s+to\s+the\s+next\s+page', re.I),
    re.compile(r'diğer\s+sayfaya\s+geçiniz', re.I),
    re.compile(r'end\s+of\s+the\s+test', re.I),
    re.compile(r'check\s+your\s+answers', re.I),
    re.compile(r'test\s+bitti', re.I),
    re.compile(r'cevaplarınızı\s+kontrol\s+ediniz', re.I),
    re.compile(r'test\s+of\s+english\s+is\s+over', re.I),
    re.compile(r'^OSYM\d+$'),
    re.compile(r'^\d{10,}[A-Z0-9]*$'),
    re.compile(r'^This\s+test\s+consists\s+of\s+\d+\s+questions', re.I),
    re.compile(r'^Bu\s+testte\s+\d+\s+soru\s+vardır', re.I),
    re.compile(r'^DOĞRU\s+CEVAPLARI\s+İŞARETLEYİNİZ', re.I),
    re.compile(r'^CEVAP\s+ANAHTARI$', re.I),
]

STOPWORDS_AND_BASIC = {
    # Pronouns, determiners, auxiliaries, prepositions, conjunctions
    'the', 'be', 'to', 'of', 'and', 'a', 'in', 'that', 'have', 'i', 'it', 'for', 'not', 'on',
    'with', 'he', 'as', 'you', 'do', 'at', 'this', 'but', 'his', 'by', 'from', 'they', 'we',
    'say', 'her', 'she', 'or', 'an', 'will', 'my', 'one', 'all', 'would', 'there', 'their',
    'what', 'so', 'up', 'out', 'if', 'about', 'who', 'get', 'which', 'go', 'me', 'when',
    'make', 'can', 'like', 'time', 'no', 'just', 'him', 'know', 'take', 'into', 'your',
    'good', 'some', 'could', 'them', 'see', 'other', 'than', 'then', 'now', 'look', 'only',
    'come', 'its', 'over', 'think', 'also', 'back', 'after', 'use', 'two', 'how', 'our',
    'work', 'first', 'well', 'way', 'even', 'new', 'want', 'because', 'any', 'these', 'give',
    'day', 'most', 'us', 'is', 'are', 'was', 'were', 'been', 'being', 'has', 'had', 'does',
    'did', 'done', 'may', 'might', 'must', 'shall', 'should', 'am', 'very', 'much', 'more',
    'many', 'such', 'own', 'same', 'few', 'both', 'each', 'every', 'still', 'while', 'where',
    'before', 'between', 'under', 'above', 'below', 'through', 'during', 'without', 'within',
    'against', 'along', 'among', 'around', 'since', 'until', 'though', 'although', 'however',
    'whether', 'either', 'neither', 'nor', 'yet', 'too', 'here', 'there', 'once', 'again',
    'another', 'those', 'whose', 'whom', 'itself', 'himself', 'herself', 'themselves',
    'ourselves', 'yourself', 'yourselves', 'myself', 'something', 'anything', 'nothing',
    'everything', 'someone', 'anyone', 'everyone', 'noone', 'somewhere', 'anywhere',
    'yes', 'not', 'never', 'always', 'often', 'sometimes', 'already', 'almost', 'rather',
    'quite', 'ever', 'away', 'down', 'off', 'near', 'far', 'long', 'short', 'high', 'low',
    'old', 'young', 'big', 'small', 'large', 'little', 'great', 'best', 'better', 'worst',
    'worse', 'last', 'next', 'second', 'third', 'four', 'five', 'six', 'seven', 'eight',
    'nine', 'ten', 'hundred', 'thousand', 'million', 'billion', 'percent', 'cent',
    # Very basic A1/A2 nouns & verbs not useful for YDS/KPDS study
    'year', 'years', 'people', 'person', 'man', 'men', 'woman', 'women', 'child', 'children',
    'world', 'life', 'hand', 'part', 'place', 'week', 'month', 'hour', 'minute', 'today',
    'night', 'morning', 'home', 'house', 'room', 'water', 'food', 'book', 'car', 'city',
    'name', 'money', 'friend', 'family', 'mother', 'father', 'school', 'student', 'teacher',
    'number', 'word', 'question', 'answer', 'thing', 'things', 'kind', 'type', 'sort',
    'lot', 'lots', 'bit', 'end', 'side', 'back', 'top', 'left', 'right', 'half', 'hour',
    'put', 'run', 'set', 'sit', 'stand', 'stop', 'talk', 'tell', 'try', 'turn', 'walk',
    'call', 'ask', 'help', 'live', 'move', 'play', 'read', 'show', 'start', 'open', 'close',
    'buy', 'eat', 'drink', 'sleep', 'feel', 'find', 'hear', 'keep', 'leave', 'let', 'seem',
    'begin', 'become', 'bring', 'need', 'mean', 'hold', 'pay', 'meet', 'want', 'send',
    'write', 'watch', 'wait', 'stay', 'speak', 'love', 'hate', 'like', 'enjoy', 'sure',
    'real', 'true', 'false', 'bad', 'hard', 'easy', 'fast', 'slow', 'hot', 'cold', 'warm',
    'red', 'blue', 'green', 'white', 'black', 'yellow', 'brown', 'dark', 'light',
    'passage', 'author', 'paragraph', 'following', 'according', 'true', 'statement',
    'underlined', 'blank', 'sentence', 'text', 'writer', 'implies', 'inferred', 'understood',
    'best', 'choose', 'correct', 'option', 'dialogue', 'complete', 'closest', 'meaning',
    'clearly', 'stated', 'main', 'idea', 'title', 'suitable', 'purpose', 'mentioned',
    'refer', 'refers', 'word', 'words', 'expression', 'space', 'fill',
    # Common non-lexical / abbreviations / Turkish bleed
    'eg', 'ie', 'etc', 'vs', 'mr', 'mrs', 'ms', 'dr', 'prof', 'st', 'un', 'us', 'uk', 'eu',
    'bir', 've', 'ile', 'için', 'olan', 'olarak', 'gibi', 'daha', 'çok', 'ama', 'fakat',
    'ancak', 'bu', 'şu', 'de', 'da', 'ki', 'ne', 'var', 'yok', 'en', 'her', 'kendi',
    'sonra', 'önce', 'kadar', 'göre', 'karşı', 'ise', 'hem', 'ya', 'üzere', 'rağmen',
    'büyük', 'küçük', 'yeni', 'eski', 'insan', 'insanlar', 'dünya', 'zaman', 'yıl',
    'gün', 'halde', 'olanlar', 'şekilde', 'durum', 'çünkü', 'oysa', 'yalnız', 'sadece',
    'bazen', 'artık', 'henüz', 'bile', 'hiç', 'tüm', 'bütün', 'diğer', 'aynı', 'farklı',
    'böyle', 'şöyle', 'nedeniyle', 'sonucu', 'arasında', 'üzerinde', 'içinde', 'dışında',
    'tarafından', 'etti', 'olan', 'olduğu', 'olduğunu', 'olan', 'olabilir', 'etmek',
    'olmak', 'yapmak', 'yapılan', 'edilen', 'verilen', 'bulunan', 'gelen', 'giden',
    'olan', 'bazı', 'birçok', 'pek', 'kısa', 'uzun', 'önemli', 'ilgili', 'sahip',
}

# Common proper nouns / country & continent names to skip in academic frequency list
PROPER_NOUN_SKIP = {
    'america', 'american', 'americans', 'europe', 'european', 'europeans', 'asia', 'asian',
    'africa', 'african', 'africans', 'australia', 'australian', 'britain', 'british',
    'england', 'english', 'france', 'french', 'germany', 'german', 'germans', 'italy',
    'italian', 'spain', 'spanish', 'russia', 'russian', 'china', 'chinese', 'japan',
    'japanese', 'india', 'indian', 'turkey', 'turkish', 'greece', 'greek', 'egypt',
    'egyptian', 'roman', 'rome', 'london', 'paris', 'berlin', 'york', 'washington',
    'chicago', 'boston', 'california', 'texas', 'florida', 'canada', 'canadian',
    'mexico', 'mexican', 'brazil', 'brazilian', 'sweden', 'swedish', 'norway', 'norwegian',
    'denmark', 'danish', 'finland', 'holland', 'dutch', 'switzerland', 'swiss', 'austria',
    'poland', 'polish', 'ireland', 'irish', 'scotland', 'scottish', 'iran', 'iraq',
    'israel', 'arab', 'arabic', 'korea', 'korean', 'vietnam', 'thailand', 'pacific',
    'atlantic', 'mediterranean', 'mars', 'venus', 'jupiter', 'saturn', 'pluto', 'earth',
    'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
    'january', 'february', 'march', 'april', 'june', 'july', 'august', 'september',
    'october', 'november', 'december', 'christ', 'christian', 'christmas', 'muslim',
    'islam', 'islamic', 'jewish', 'greek', 'latin', 'shakespeare', 'darwin', 'einstein',
    'newton', 'freud', 'plato', 'aristotle', 'nasa', 'nato', 'who', 'unesco', 'unicef',
    'john', 'paul', 'mary', 'james', 'david', 'michael', 'robert', 'william', 'george',
    'henry', 'charles', 'thomas', 'richard', 'peter', 'anna', 'sarah', 'jane', 'emma',
    'mark', 'smith', 'brown', 'jones', 'wilson', 'taylor', 'martin', 'lewis', 'clark',
    'soviet', 'western', 'eastern', 'northern', 'southern', 'united', 'states', 'kingdom',
    'university', 'college', 'harvard', 'oxford', 'cambridge', 'stanford', 'yale',
    'century', 'centuries', 'modern', 'ancient', 'million', 'billion', 'thousand',
    'however', 'therefore', 'moreover', 'furthermore', 'nevertheless', 'meanwhile',
    'although', 'though', 'whereas', 'unless', 'because', 'despite', 'besides',
}

TURKISH_CHAR_RE = re.compile(r'[çğıöşüÇĞİÖŞÜ]')
TURKISH_WORD_RE = re.compile(r'\b(olan|olarak|gibi|için|ancak|çünkü|büyük|küçük|şekilde|olduğu|edilen|yapılan|insanlar|arasında|tarafından|bulunan|sağlayan|nedeniyle|daha|çok|birçok|üzerinde|sonra|önce|kadar|sadece|oldukça|birlikte|gerekli|önemli|ilgili|karşı|böylece|rağmen|bununla|özellikle|yaklaşık)\b', re.I)

# Load system English dictionary for lightweight deterministic lemmatization
def load_english_vocab():
    vocab = set()
    for p in ('/usr/share/dict/american-english', '/usr/share/dict/british-english'):
        if os.path.exists(p):
            with open(p, 'r', encoding='utf-8', errors='ignore') as f:
                for line in f:
                    w = line.strip()
                    if w.isalpha() and w.islower():
                        vocab.add(w)
    return vocab

EN_DICT = load_english_vocab()

IRREGULAR_LEMMAS = {
    'was': 'be', 'were': 'be', 'been': 'be', 'is': 'be', 'are': 'be', 'am': 'be',
    'had': 'have', 'has': 'have', 'having': 'have',
    'did': 'do', 'does': 'do', 'done': 'do',
    'went': 'go', 'gone': 'go', 'going': 'go',
    'came': 'come', 'became': 'become', 'began': 'begin', 'begun': 'begin',
    'broke': 'break', 'broken': 'break', 'brought': 'bring', 'built': 'build',
    'caught': 'catch', 'chose': 'choose', 'chosen': 'choose', 'dealt': 'deal',
    'drawn': 'draw', 'drew': 'draw', 'driven': 'drive', 'drove': 'drive',
    'fallen': 'fall', 'fell': 'fall', 'felt': 'feel', 'fought': 'fight',
    'found': 'find', 'forgot': 'forget', 'forgotten': 'forget', 'gave': 'give',
    'given': 'give', 'grew': 'grow', 'grown': 'grow', 'heard': 'hear',
    'held': 'hold', 'kept': 'keep', 'knew': 'know', 'known': 'know',
    'laid': 'lay', 'led': 'lead', 'left': 'leave', 'lent': 'lend',
    'lost': 'lose', 'made': 'make', 'meant': 'mean', 'met': 'meet',
    'paid': 'pay', 'proven': 'prove', 'risen': 'rise', 'rose': 'rise',
    'ran': 'run', 'said': 'say', 'saw': 'see', 'seen': 'see',
    'sought': 'seek', 'sold': 'sell', 'sent': 'send', 'shook': 'shake',
    'shown': 'show', 'sold': 'sell', 'spent': 'spend', 'spoke': 'speak',
    'spoken': 'speak', 'spread': 'spread', 'stood': 'stand', 'stole': 'steal',
    'struck': 'strike', 'taken': 'take', 'took': 'take', 'taught': 'teach',
    'thought': 'think', 'threw': 'throw', 'thrown': 'throw', 'understood': 'understand',
    'wore': 'wear', 'worn': 'wear', 'won': 'win', 'wrote': 'write', 'written': 'write',
    'arisen': 'arise', 'arose': 'arise', 'borne': 'bear', 'bound': 'bind',
    'blown': 'blow', 'blew': 'blow', 'bred': 'breed', 'cast': 'cast',
    'clung': 'cling', 'crept': 'creep', 'dug': 'dig', 'fed': 'feed',
    'fled': 'flee', 'flung': 'fling', 'forbade': 'forbid', 'forbidden': 'forbid',
    'froze': 'freeze', 'frozen': 'freeze', 'hidden': 'hide', 'hid': 'hide',
    'hung': 'hang', 'lit': 'light', 'mistaken': 'mistake', 'mistook': 'mistake',
    'overcame': 'overcome', 'overtaken': 'overtake', 'ridden': 'ride', 'rode': 'ride',
    'rung': 'ring', 'rang': 'ring', 'sank': 'sink', 'sunk': 'sink',
    'shrank': 'shrink', 'shrunk': 'shrink', 'slept': 'sleep', 'slid': 'slide',
    'spun': 'spin', 'sprang': 'spring', 'sprung': 'spring', 'stuck': 'stick',
    'stung': 'sting', 'swore': 'swear', 'sworn': 'swear', 'swept': 'sweep',
    'swam': 'swim', 'swum': 'swim', 'swung': 'swing', 'torn': 'tear', 'tore': 'tear',
    'undergone': 'undergo', 'underwent': 'undergo', 'undertaken': 'undertake',
    'undertook': 'undertake', 'wept': 'weep', 'withdrawn': 'withdraw', 'withdrew': 'withdraw',
    'phenomena': 'phenomenon', 'criteria': 'criterion', 'analyses': 'analysis',
    'crises': 'crisis', 'hypotheses': 'hypothesis', 'theses': 'thesis',
    'bases': 'basis', 'data': 'datum', 'media': 'medium', 'fungi': 'fungus',
    'bacteria': 'bacterium', 'nuclei': 'nucleus', 'stimuli': 'stimulus',
    'species': 'species', 'series': 'series',
    'leaves': 'leaf', 'lives': 'life', 'selves': 'self', 'wives': 'wife',
    'children': 'child', 'people': 'person', 'men': 'man', 'women': 'woman',
}

def lemmatize(word):
    w = word.lower().strip()
    if w in IRREGULAR_LEMMAS:
        return IRREGULAR_LEMMAS[w]
    if len(w) <= 3:
        return w
    # Protect common non-plural -s / -ed / -ing words
    if w in ('process', 'progress', 'access', 'assess', 'address', 'status', 'focus', 'crisis',
             'basis', 'analysis', 'evidence', 'series', 'species', 'various', 'previous',
             'obvious', 'serious', 'numerous', 'continuous', 'famous', 'dangerous', 'enormous',
             'curious', 'conscious', 'anxious', 'religious', 'tremendous', 'ambitious',
             'finding', 'findings', 'meaning', 'building', 'meeting', 'feeling', 'training',
             'painting', 'opening', 'warning', 'setting', 'understanding', 'learning',
             'reading', 'writing', 'living', 'housing', 'funding', 'shopping', 'heating',
             'cooling', 'clothing', 'wedding', 'morning', 'evening', 'during', 'spring',
             'following', 'leading', 'increasing', 'growing', 'existing', 'developing',
             'interesting', 'surprising', 'exciting', 'amazing', 'rising', 'falling',
             'limited', 'related', 'concerned', 'involved', 'expected', 'required',
             'increased', 'reduced', 'damaged', 'advanced', 'detailed', 'complicated',
             'developed', 'industrialized', 'skilled', 'trained', 'crowded', 'isolated',
             'united', 'needed', 'based', 'used', 'called', 'known', 'associated',
             'regardless', 'nevertheless', 'nonetheless', 'further', 'rather', 'other',
             'however', 'together', 'whether', 'either', 'neither', 'better', 'matter',
             'water', 'later', 'after', 'under', 'over', 'never', 'ever', 'another',
             'consider', 'offer', 'cover', 'suffer', 'differ', 'discover', 'recover',
             'deliver', 'transfer', 'refer', 'prefer', 'enter', 'alter', 'filter', 'trigger',
             'foster', 'hinder', 'wander', 'render', 'gather', 'bother', 'border', 'order',
             'murder', 'powder', 'tower', 'power', 'lower', 'flower', 'answer', 'member',
             'number', 'factor', 'sector', 'doctor', 'author', 'major', 'minor', 'senior',
             'junior', 'prior', 'similar', 'regular', 'popular', 'particular', 'nuclear',
             'solar', 'polar', 'lunar', 'familiar', 'circular', 'cellular', 'molecular',
             'layer', 'player', 'prayer', 'carrier', 'barrier', 'employer', 'worker',
             'researcher', 'teacher', 'writer', 'reader', 'leader', 'speaker', 'consumer',
             'producer', 'supplier', 'customer', 'partner', 'founder', 'observer', 'explorer',
             'driver', 'winner', 'owner', 'user', 'computer', 'weather', 'feather', 'leather',
             'cancer', 'danger', 'anger', 'hunger', 'finger', 'winter', 'summer', 'river',
             'silver', 'copper', 'paper', 'fiber', 'border', 'gender', 'species', 'debris',
             'thesis', 'bias', 'atlas', 'gas', 'bus', 'plus', 'thus', 'campus', 'virus',
             'bonus', 'radius', 'genius', 'consensus', 'apparatus', 'towards', 'toward',
             'always', 'perhaps', 'whereas', 'besides', 'across', 'less', 'unless', 'loss',
             'mass', 'class', 'glass', 'pass', 'grass', 'stress', 'press', 'dress', 'witness',
             'illness', 'business', 'fitness', 'awareness', 'happiness', 'darkness', 'weakness',
             'series', 'species', 'means', 'news', 'politics', 'economics', 'physics',
             'mathematics', 'ethics', 'genetics', 'linguistics', 'statistics', 'mechanics'):
        return w

    # Try plural -ies -> -y, -ves -> -f/-fe, -es, -s
    if w.endswith('ies') and len(w) > 4:
        cand = w[:-3] + 'y'
        if cand in EN_DICT:
            return cand
    if w.endswith('ses') or w.endswith('xes') or w.endswith('zes') or w.endswith('ches') or w.endswith('shes'):
        cand = w[:-2]
        if cand in EN_DICT:
            return cand
    if w.endswith('s') and not w.endswith('ss') and not w.endswith('us') and not w.endswith('is') and len(w) > 4:
        cand = w[:-1]
        if cand in EN_DICT:
            return cand

    # Verb -ed / -ing light normalization (only if base is in EN_DICT)
    if w.endswith('ied') and len(w) > 4:
        cand = w[:-3] + 'y'
        if cand in EN_DICT:
            return cand
    if w.endswith('ing') and len(w) > 5:
        base = w[:-3]
        if len(base) >= 3 and base[-1] == base[-2] and base[:-1] in EN_DICT:
            return base[:-1]
        if base + 'e' in EN_DICT and base not in EN_DICT:
            return base + 'e'
        if base in EN_DICT:
            return base
    if w.endswith('ed') and len(w) > 4:
        base = w[:-2]
        if len(base) >= 3 and base[-1] == base[-2] and base[:-1] in EN_DICT:
            return base[:-1]
        if base in EN_DICT and (base + 'e') not in EN_DICT:
            return base
        if (w[:-1]) in EN_DICT:
            return w[:-1]
        if base in EN_DICT:
            return base
    return w


def is_turkish_text(text):
    if not text:
        return False
    if TURKISH_CHAR_RE.search(text):
        return True
    hits = len(TURKISH_WORD_RE.findall(text))
    words = max(1, len(text.split()))
    return hits >= 2 or (hits >= 1 and words <= 6)


def clean_text(s):
    if not s:
        return ''
    s = s.replace('\u00a0', ' ').replace('\u200b', '').replace('\ufeff', '')
    # Normalize curly quotes & dashes
    s = s.replace('’', "'").replace('‘', "'").replace('“', '"').replace('”', '"')
    s = s.replace('–', '-').replace('—', '-')
    # Normalize blanks (---, ----, -----, ___) to "----"
    s = re.sub(r'_{3,}|(?:\s*-){3,}\s*|\-{3,}', ' ---- ', s)
    # Fix punctuation spacing
    s = re.sub(r'\s+([,.;:!?])', r'\1', s)
    s = re.sub(r'\s+', ' ', s).strip()
    # Fix soft hyphens inside wrapped words: "socio- economic" kept if real hyphen, but "in- crease" -> check
    s = re.sub(r'([A-Za-z])-\s+([a-z])', lambda m: m.group(1) + '-' + m.group(2) if (m.group(1) + m.group(2)).lower() not in EN_DICT else m.group(1) + m.group(2), s)
    return s


def join_lines_smart(lines):
    """Join lines from a PDF column, preserving hyphenated compounds and joining soft line-break hyphens."""
    out = []
    for ln in lines:
        ln = ln.strip()
        if not ln:
            continue
        if out and out[-1].endswith('-') and not out[-1].endswith('--'):
            prev_word = re.findall(r'([A-Za-z]+)-$', out[-1])
            next_word = re.match(r'^([A-Za-z]+)', ln)
            if prev_word and next_word:
                joined = (prev_word[0] + next_word.group(1)).lower()
                if joined in EN_DICT or (prev_word[0].lower() in ('co', 're', 'pre', 'non', 'anti', 'sub', 'inter', 'trans', 'multi', 'over', 'under', 'semi', 'micro', 'macro', 'socio', 'well', 'self', 'long', 'short', 'high', 'low', 'half', 'mid', 'post', 'ex', 'all')):
                    if joined in EN_DICT and prev_word[0].lower() not in ('well', 'self', 'long', 'short', 'high', 'low', 'half', 'mid', 'non', 'anti', 'co', 'ex', 'all'):
                        out[-1] = out[-1][:-1] + ln
                        continue
        out.append(ln)
    return clean_text(' '.join(out))


def md5_file(path):
    h = hashlib.md5()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(65536), b''):
            h.update(chunk)
    return h.hexdigest()


def get_pdf_page_count(pdf_path):
    res = subprocess.run(['pdfinfo', pdf_path], capture_output=True, text=True)
    m = re.search(r'Pages:\s+(\d+)', res.stdout)
    return int(m.group(1)) if m else 0


def extract_answer_key(pdf_path, total_pages, expected_count):
    """Extract answer key from last 1-2 pages of a full ÖSYM booklet."""
    answers = {}
    for pnum in (total_pages, total_pages - 1):
        if pnum < 1:
            continue
        layout = subprocess.run(
            ['pdftotext', '-f', str(pnum), '-l', str(pnum), '-layout', pdf_path, '-'],
            capture_output=True, text=True
        ).stdout
        # Match "1. A", "48.  C", etc.
        pairs = re.findall(r'(?<!\d)(\d{1,3})\.\s+([A-E])(?![A-Za-z])', layout)
        for k, v in pairs:
            ki = int(k)
            if 1 <= ki <= expected_count:
                answers[ki] = v
        if len(answers) >= expected_count * 0.9:
            break
    # Fallback: bbox pairing if numbers and letters were in separate columns (e.g. 2017+ weird layout)
    if len(answers) < expected_count * 0.9:
        bbox = subprocess.run(
            ['pdftotext', '-f', str(total_pages), '-l', str(total_pages), '-bbox', pdf_path, '-'],
            capture_output=True, text=True
        ).stdout
        nums, lets = [], []
        try:
            root_el = ET.fromstring(bbox)
            ns = {'x': 'http://www.w3.org/1999/xhtml'}
            for w in root_el.findall('.//x:word', ns):
                t = (w.text or '').strip()
                x0 = float(w.attrib['xMin'])
                y0 = float(w.attrib['yMin'])
                if re.match(r'^\d{1,3}\.$', t):
                    ki = int(t[:-1])
                    if 1 <= ki <= expected_count:
                        nums.append((ki, x0, y0))
                elif re.match(r'^[A-E]$', t):
                    lets.append((t, x0, y0))
            for ki, nx, ny in nums:
                # Find closest letter to the right on same horizontal line
                cands = [(abs(ly - ny), lx - nx, lt) for lt, lx, ly in lets if 5 < lx - nx < 120 and abs(ly - ny) < 8]
                if cands:
                    cands.sort()
                    answers[ki] = cands[0][2]
        except ET.ParseError:
            pass
    return answers


def is_watermark_word(text, x0, y0, x1, y1, pw, ph):
    w = x1 - x0
    h = y1 - y0
    xc = (x0 + x1) / 2.0
    # Tall/vertical single characters or fragments in gutter/margins
    if w > 0 and h > w * 2.2 and len(text) <= 4:
        return True
    # Common ÖSYM watermark center strip
    if pw * 0.45 <= x0 and x1 <= pw * 0.55 and text in WATERMARK_WORDS:
        return True
    # Stray watermark rotated characters
    if text in ('Ö', 'SY', 'SYM', 'YM', 'ÖS') and w < 30:
        return True
    # Barcode/hash gibberish at top/bottom of modern 10% booklets
    if (y0 < 68 or y0 > ph - 62) and not text.isdigit():
        return True
    return False


def group_words_into_lines(words, y_tol=3.6):
    if not words:
        return []
    words_sorted = sorted(words, key=lambda w: (w['y0'], w['x0']))
    lines = []
    cur = [words_sorted[0]]
    cur_y = words_sorted[0]['y0']
    for w in words_sorted[1:]:
        if abs(w['y0'] - cur_y) <= y_tol:
            cur.append(w)
            cur_y = (cur_y * (len(cur) - 1) + w['y0']) / len(cur)
        else:
            cur.sort(key=lambda z: z['x0'])
            lines.append(cur)
            cur = [w]
            cur_y = w['y0']
    cur.sort(key=lambda z: z['x0'])
    lines.append(cur)
    return lines


def detect_watermark_band_words(page_words, pw, ph, body_bh=None):
    """Filter out giant Ö/S/Y/M and diagonal ÖSYM copyright watermark glyphs using font-height fingerprinting."""
    if body_bh is None:
        bhs = sorted(max(0.5, w['y1'] - w['y0']) for w in page_words if w['text'].isalpha() and len(w['text']) >= 3)
        body_bh = bhs[len(bhs) // 2] if bhs else 11.7

    cleaned = []
    for w in page_words:
        t = w['text']
        bh = max(0.5, w['y1'] - w['y0'])
        # 1. Giant ÖSYM background watermark letters (bh = 40..200pt)
        if bh > max(26.0, body_bh * 2.1):
            continue
        # 2. Diagonal "Bu soruların telif hakları ÖSYM'ye aittir..." watermark fragments:
        #    their bounding box height is either noticeably smaller/larger than body_bh
        #    (e.g. ~8.7..10.0 or ~14.5..16.5 in 11.7pt YDS PDFs) AND they are short Turkish fragments.
        if abs(bh - body_bh) > 1.35 and t in WATERMARK_WORDS:
            continue
        # 3. Any isolated stray ÖSYM watermark glyph regardless of height (rare non-English uppercase)
        if t in ('ÖS', 'SY', 'YM', 'SYM', 'ÖSYM') or (t == 'Ö' and bh > body_bh * 1.1):
            continue
        # 4. Non-printable or mojibake from barcode overlay
        if any(ord(ch) > 591 and ch not in '–—‘’“”•…°ºª€£¥×÷−≥≤±→←' for ch in t):
            continue
        cleaned.append(w)
    return cleaned


def find_page_gutter_x(words, pw):
    """Find the exact x coordinate separating left and right columns inside [0.47*pw, 0.525*pw],
    picking the leftmost minimum-coverage bin so hanging right-column question numbers stay on the right."""
    bins = 200
    cov = [0] * bins
    for w in words:
        if (w['x1'] - w['x0']) > pw * 0.45:
            continue
        a = max(0, int(w['x0'] / pw * bins))
        b = min(bins - 1, int(w['x1'] / pw * bins))
        for k in range(a, b + 1):
            cov[k] += 1
    lo = int(0.47 * bins)
    hi = int(0.525 * bins)
    best_cov = min(cov[lo:hi + 1])
    best_indices = [k for k in range(lo, hi + 1) if cov[k] == best_cov]
    best_k = best_indices[0]
    return (best_k + 0.5) / bins * pw


def extract_columns_bbox(pdf_path, start_page=1, end_page=None):
    """Extract ordered text lines per column across content pages using pdftotext -bbox."""
    cmd = ['pdftotext', '-bbox']
    if start_page:
        cmd += ['-f', str(start_page)]
    if end_page:
        cmd += ['-l', str(end_page)]
    cmd += [pdf_path, '-']
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0 or not res.stdout.strip():
        return []

    xml_text = re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f]', '', res.stdout)
    try:
        root_el = ET.fromstring(xml_text)
    except ET.ParseError as e:
        print(f'  [WARN] XML parse error in {os.path.basename(pdf_path)}: {e}', file=sys.stderr)
        return []

    ns = {'x': 'http://www.w3.org/1999/xhtml'}
    # Compute document-wide body text height from alpha words len>=4 across all pages
    doc_bhs = []
    for w_el in root_el.findall('.//x:word', ns):
        t = (w_el.text or '').strip()
        if len(t) >= 4 and t.isalpha() and t.islower():
            bh = float(w_el.attrib['yMax']) - float(w_el.attrib['yMin'])
            if 6.0 <= bh <= 18.0:
                doc_bhs.append(round(bh, 1))
    body_bh = Counter(doc_bhs).most_common(1)[0][0] if doc_bhs else 11.7

    pages_out = []
    for p_idx, page_el in enumerate(root_el.findall('.//x:page', ns), start=start_page):
        pw = float(page_el.attrib.get('width', 595))
        ph = float(page_el.attrib.get('height', 842))

        raw_words = []
        for w_el in page_el.findall('.//x:word', ns):
            t = (w_el.text or '').strip()
            if not t:
                continue
            x0 = float(w_el.attrib['xMin'])
            y0 = float(w_el.attrib['yMin'])
            x1 = float(w_el.attrib['xMax'])
            y1 = float(w_el.attrib['yMax'])
            # Exclude running header & footer bands
            if y0 < 60 or y1 > ph - 50:
                continue
            raw_words.append({'text': t, 'x0': x0, 'y0': y0, 'x1': x1, 'y1': y1, 'xc': (x0 + x1) / 2.0})

        raw_words = detect_watermark_band_words(raw_words, pw, ph, body_bh=body_bh)
        if not raw_words:
            continue

        # Second watermark pass: remove diagonal copyright notice text lines/tokens
        # Notice ÖSYM 2019-2026 booklets print vertical/diagonal "Bu", "so", "ru", "l", "ar", "ın" etc.
        # In the same PDF their vertical position slopes steeply AND their height differs slightly from body_bh
        # OR they sit inside the exact margin/diagonal band. Also strip tokens at exact far-left/right edges.
        filtered = []
        for w in raw_words:
            bh = w['y1'] - w['y0']
            # Drop tokens whose height is clearly not body text (keep slightly taller section/DOĞRU CEVAP bold & slightly shorter superscripts)
            if bh > body_bh + 2.8 and w['text'] not in ('DOĞRU', 'CEVAP:'):
                continue
            if w['x0'] > pw - 28 and len(w['text']) <= 3:
                continue
            if w['x1'] < 24 and len(w['text']) <= 3:
                continue
            filtered.append(w)

        if not filtered:
            continue

        # Detect the single vertical column gutter for this page!
        gutter_x = find_page_gutter_x(filtered, pw)

        # Group ALL words on page into visual lines ONLY to detect & drop footer / boilerplate lines
        # and full-width section headers (e.g. KPDS 2006-2008 wide instruction banners)
        left_words = []
        right_words = []
        full_width_lines = []

        # Track whether a page is mostly full-width or 2-column
        all_lines = group_words_into_lines(filtered, y_tol=3.6)
        for ln in all_lines:
            ln_text = ' '.join(w['text'] for w in ln).strip()
            if any(pat.search(ln_text) for pat in FOOTER_PATTERNS):
                continue
            if ln[0]['y0'] > ph - 78 and re.match(r'^\d{1,2}$', ln_text):
                continue
            if re.search(r'(telif\s+hak|yazılı\s+izni\s+olmadan|hiçbir\s+kişi,\s+kurum|yasal\s+sorumlulu)', ln_text, re.I):
                continue
            if all(w['text'] in ('Ö', 'S', 'Y', 'M', 'ÖS', 'SY', 'YM') for w in ln):
                continue

            # Check if line genuinely spans continuously across gutter_x (never merge two columns!)
            spans_left = any(w['x0'] < pw * 0.35 for w in ln)
            spans_right = any(w['x1'] > pw * 0.65 for w in ln)
            crosses_gutter = False
            if spans_left and spans_right and not INSTR_RE.match(ln_text):
                has_straddle = any(w['x0'] < gutter_x - 3 and w['x1'] > gutter_x + 3 for w in ln)
                if has_straddle:
                    crosses_gutter = True
                else:
                    left_side = [w for w in ln if w['xc'] < gutter_x]
                    right_side = [w for w in ln if w['xc'] >= gutter_x]
                    if left_side and right_side:
                        gap = right_side[0]['x0'] - left_side[-1]['x1']
                        # Require very tight prose spacing (< 6.5pt) AND right side not starting a question or option
                        if gap < 6.5 and not re.match(r'^(\d{1,3}\.|[A-E]\))$', right_side[0]['text']):
                            crosses_gutter = True
            if crosses_gutter:
                full_width_lines.append((ln[0]['y0'], ln_text))
                continue

            # Assign each word to left or right column strictly by page gutter_x
            # Rescue hanging right-column question numbers (e.g. "4." / "30." sitting just left of gutter_x)
            for idx_w, w in enumerate(ln):
                if abs(w['xc'] - gutter_x) < 10 and w['text'] in ('Ö', 'S', 'Y', 'M', 'ÖS', 'SY', 'YM', 'SYM'):
                    continue
                is_hanging_right_qnum = (
                    re.match(r'^\d{1,3}\.$', w['text'])
                    and (gutter_x - 26 <= w['x0'] <= gutter_x + 4)
                    and w['x0'] >= pw * 0.49
                )
                if is_hanging_right_qnum:
                    right_words.append(w)
                elif w['x0'] < gutter_x - 2:
                    left_words.append(w)
                else:
                    right_words.append(w)

        def clean_col_lines(col_words):
            out = []
            for ln in group_words_into_lines(col_words, y_tol=3.8):
                # Drop any leftover isolated watermark chars floating vertically outside normal text
                t = ' '.join(w['text'] for w in ln).strip()
                if not t:
                    continue
                if any(pat.search(t) for pat in FOOTER_PATTERNS):
                    continue
                if re.match(r'^DOĞRU\s+CEVAP', t, re.I):
                    out.append((ln[0]['y0'], t))
                    continue
                # Drop single garbage tokens from copyright watermark
                if t in ('Ö', 'S', 'Y', 'M', 'ÖS', 'SY', 'YM', 'SYM', 'ÖSYM'):
                    continue
                toks = t.split()
                if len(toks) == 1 and toks[0] in ('Bu', 'so', 'ru', 'ız', 'ın', 'te', 'hi', 'lif', 'çb', 'ha', 'ir', 'şi', 'ur', 'um', 've', 'ya', 'ku', 'lu', 'ş', 'ta', 'ra', 'fın', 'da', 'lla', 'nı', 'la', 'az', 'olm', 'ak', ',k', '’ni', 'zıl', 'zn', 'ait', 'tir.', 'So'):
                    continue
                out.append((ln[0]['y0'], t))
            return out

        # Note: in 2015-yds-1/2016-yds-1, a stray column-edge token '6.' or '5.' might sit alone with its body pushed down.
        # In clean_col_lines, keep normal lines. Also ignore 'DOĞRU CEVAP' font-size filter and read straight from y0.
        left_lines = clean_col_lines(left_words)
        right_lines = clean_col_lines(right_words)

        page_lines = []
        if full_width_lines:
            min_col_y = min([y for y, _ in left_lines] + [y for y, _ in right_lines] + [9999])
            for _, t in sorted((y, t) for y, t in full_width_lines if y < min_col_y + 12):
                page_lines.append(t)
            for _, t in left_lines:
                page_lines.append(t)
            for _, t in right_lines:
                page_lines.append(t)
            for _, t in sorted((y, t) for y, t in full_width_lines if y >= min_col_y + 12):
                page_lines.append(t)
        else:
            for _, t in left_lines:
                page_lines.append(t)
            for _, t in right_lines:
                page_lines.append(t)

        # Final cleanup
        cleaned_lines = []
        for t in page_lines:
            if t in ('A', 'B', 'C', 'D', 'E'):
                continue
            if re.match(r'^\s*İNGİLİZCE\s*$', t) or re.match(r'^\s*TEST OF ENGLISH\s*$', t):
                continue
            if re.match(r'^\s*KPDS\s+İNG', t):
                continue
            if re.match(r'^\d{4}\s*-\s*(YDS|KPDS)', t, re.I):
                continue
            cleaned_lines.append(t)

        pages_out.append({'page': p_idx, 'lines': cleaned_lines})
    return pages_out


# Instruction header matching e.g.:
# "1. - 6. sorularda, ..."
# "1-6: For these questions, ..."
# "43-46: Answer these questions according to the passage below."
# "43. - 46. soruları aşağıdaki parçaya göre cevaplayınız."
# "16. – 20. sorularda, aşağıdaki parçada numaralanmış ..."
INSTR_RE = re.compile(
    r'^(\d{1,3})\s*\.?\s*[-–—]\s*(\d{1,3})\s*\.?\s*[:.]?\s*(sorular[ıi]|sorularda|For these questions|Answer these questions|Answer questions|Read the passage)',
    re.I
)
QUESTION_START_RE = re.compile(r'^(\d{1,3})\.\s*(.*)$')
DOGRU_CEVAP_RE = re.compile(r'\bDOĞRU\s+CEVAP\s*[:.]?\s*([A-E])\b', re.I)
OPTION_INLINE_RE = re.compile(r'(?:^|\s)([A-E])\)\s*')


def classify_section(q_num, instr_text, total_expected, stem=''):
    it = (instr_text or '').lower()
    st = (stem or '').lower()
    # Explicit instruction-based classification first
    if 'parçada numaralanmış' in it or 'numbered blanks' in it or 'numbered spaces' in it or re.search(r'\(\d{1,2}\)\s*----', st):
        return 'cloze'
    if 'parçaya göre' in it or 'according to the passage' in it or 'answer these questions' in it or 'aşağıdaki parçaya' in it:
        return 'reading'
    if 'diyalog' in it or 'dialogue' in it or 'complete the dialogue' in it:
        return 'dialogue'
    if 'anlamca en yakın' in it or 'closest in meaning' in it:
        return 'restatement'
    if 'anlam bütünlüğünü bozan' in it or 'irrelevant' in it or 'odd sentence' in it or (re.search(r'\(i\).*\(ii\).*\(iii\).*\(iv\).*\(v\)', st)):
        return 'irrelevant'
    if 'parçada boş bırakılan' in it or 'boş bırakılan yere, anlam bütünlüğünü' in it or 'parçanın anlam bütünlüğünü' in it or 'paragraph' in it and ('complete' in it or 'blank' in it):
        return 'paragraph'
    if 'türkçe cümleye' in it or 'ingilizce cümleye' in it or 'turkish translation' in it or 'english translation' in it or 'türkçe karşılığı' in it or 'ingilizce karşılığı' in it or 'translation' in it:
        return 'translation'
    if 'cümleyi uygun şekilde tamamlayan' in it or 'complete the given sentence' in it or 'complete the sentence' in it:
        return 'sentence'

    # Fallback by standard ÖSYM question numbering
    if total_expected == 100:
        # KPDS 2006-2010 actual structure (100 questions)
        if 1 <= q_num <= 6:
            return 'vocab'
        if 7 <= q_num <= 15:
            return 'grammar'
        if 16 <= q_num <= 25:
            return 'cloze'
        if 26 <= q_num <= 35:
            return 'sentence'
        if 36 <= q_num <= 45:
            return 'translation'
        if 46 <= q_num <= 51:
            return 'paragraph'
        if 52 <= q_num <= 57:
            return 'dialogue'
        if 58 <= q_num <= 63:
            return 'irrelevant'
        if 64 <= q_num <= 69:
            return 'restatement'
        if 70 <= q_num <= 75:
            return 'dialogue'
        if 76 <= q_num <= 100:
            return 'reading'
    else:
        # Standard 80-question YDS / KPDS 2012
        if 1 <= q_num <= 6:
            return 'vocab'
        if 7 <= q_num <= 16:
            return 'grammar'
        if 17 <= q_num <= 26:
            return 'cloze'
        if 27 <= q_num <= 36:
            return 'sentence'
        if 37 <= q_num <= 42:
            return 'translation'
        if 43 <= q_num <= 62:
            return 'reading'
        if 63 <= q_num <= 67:
            return 'dialogue'
        if 68 <= q_num <= 71:
            return 'restatement'
        if 72 <= q_num <= 75:
            return 'paragraph'
        if 76 <= q_num <= 80:
            return 'irrelevant'
    return 'grammar'


def refine_kpds_section(q_num, instr_text, stem, options):
    """Extra accuracy for KPDS 2006-2010 where 42-80 order varies slightly from YDS."""
    it = (instr_text or '').lower()
    st = (stem or '').lower()
    if any(k in it for k in ('durumda söylenmiş', 'what would you say', 'in this situation')):
        return 'dialogue'
    if re.search(r'\(i\)\s', st) and re.search(r'\(v\)\s', st):
        return 'irrelevant'
    if is_turkish_text(stem) or (len(options) >= 3 and sum(1 for o in options if is_turkish_text(o)) >= 3):
        return 'translation'
    if ('A:' in stem and 'B:' in stem) or re.search(r'[A-Z][a-z]+:\s*[-–]', stem):
        return 'dialogue'
    return None


def split_options_from_lines(opt_lines):
    """Parse A) ... B) ... C) ... D) ... E) ... cleanly even when multiple options share one line."""
    full = ' '.join(opt_lines)
    # Match option markers A) .. E) ensuring we pick in order A, B, C, D, E
    markers = []
    search_from = 0
    for letter in ('A', 'B', 'C', 'D', 'E'):
        pat = re.compile(r'(?:^|\s|\n)' + letter + r'\)\s*')
        m = pat.search(full, search_from)
        if not m:
            return None
        # Find exact start of "A)"
        m_start = m.start()
        if full[m_start].isspace():
            m_start += 1
        markers.append((letter, m_start, m.end()))
        search_from = m.end()

    opts = []
    for i in range(5):
        start = markers[i][2]
        end = markers[i + 1][1] if i < 4 else len(full)
        txt = clean_text(full[start:end])
        opts.append(txt)
    return opts


def parse_exam_pdf(pdf_path, meta, kpds_keys=None):
    total_pages = get_pdf_page_count(pdf_path)
    is_sample = meta['sample']
    expected_total = 100 if (meta['dataset'] == 'kpds' and meta['year'] <= 2010) else 80

    # Find answer key for full exams
    ans_key = {}
    end_content_page = total_pages
    if not is_sample:
        if meta['dataset'] == 'kpds' and meta['year'] <= 2008:
            if kpds_keys and meta['examId'] in kpds_keys:
                entry = kpds_keys[meta['examId']]
                ans_key = {int(k): v['answer'] if isinstance(v, dict) else v for k, v in entry.get('answers', {}).items()}
        else:
            ans_key = extract_answer_key(pdf_path, total_pages, expected_total)
            if len(ans_key) >= expected_total * 0.8:
                # Check if last page is purely answer key
                last_txt = subprocess.run(['pdftotext', '-f', str(total_pages), '-l', str(total_pages), pdf_path, '-'], capture_output=True, text=True).stdout
                if len(re.findall(r'\b\d{1,3}\.\s*[A-E]\b', last_txt)) >= 15 or ('TEST OF ENGLISH' in last_txt and len(last_txt) < 7000):
                    end_content_page = total_pages - 1

    # Detect start page (skip cover + instructions page)
    start_page = 1
    for p in range(1, min(5, end_content_page + 1)):
        ptxt = subprocess.run(['pdftotext', '-f', str(p), '-l', str(p), pdf_path, '-'], capture_output=True, text=True).stdout
        if re.search(r'(1\.\s*[-–]\s*6\.|1\s*[-–]\s*6\s*:|1\.\s*[-–]\s*15\.|5\.\s+Solar|5\.\s+There|5\.\s+Cells|5\.\s+Kosrae|5\.\s+In the resort|5\.\s+Dublin|1\.\s+[A-Z])', ptxt):
            start_page = p
            break

    pages = extract_columns_bbox(pdf_path, start_page=start_page, end_page=end_content_page)
    lines = []
    for pg in pages:
        for ln in pg['lines']:
            ln = ln.strip()
            if ln:
                lines.append(ln)

    # Walk lines to extract instruction sections, passages, questions, options, inline DOĞRU CEVAP
    questions = []
    passages = {}
    passage_counter = 0

    cur_instr = ''
    cur_instr_range = (0, 0)
    cur_passage_id = None
    cur_passage_lines = []
    collecting_passage = False
    passage_range = (0, 0)

    cur_q_num = None
    cur_q_stem = []
    cur_q_opts = []
    in_options = False
    cur_inline_ans = None

    def flush_passage():
        nonlocal cur_passage_id, cur_passage_lines, collecting_passage
        if cur_passage_lines:
            text = join_lines_smart(cur_passage_lines)
            if len(text) >= 40:
                if not cur_passage_id:
                    nonlocal passage_counter
                    passage_counter += 1
                    cur_passage_id = f"{meta['examId']}-p{passage_counter}"
                passages[cur_passage_id] = text
        cur_passage_lines = []
        collecting_passage = False

    def flush_question():
        nonlocal cur_q_num, cur_q_stem, cur_q_opts, in_options, cur_inline_ans
        if cur_q_num is None:
            return
        # If no options (stub from %10 booklet), skip
        opts = split_options_from_lines(cur_q_opts) if cur_q_opts else None
        stem = join_lines_smart(cur_q_stem)

        # Handle case where A) appeared on last stem line
        if not opts and cur_q_stem:
            combined = cur_q_stem + cur_q_opts
            joined_all = ' '.join(combined)
            m_a = re.search(r'(?:^|\s)A\)\s*', joined_all)
            if m_a:
                idx = m_a.start()
                stem = clean_text(joined_all[:idx])
                opts = split_options_from_lines([joined_all[idx:]])

        # Determine section early so Cloze Test items (which have no stem text!) are preserved!
        sec_preview = classify_section(cur_q_num, cur_instr, expected_total, stem)
        pid_preview = cur_passage_id if (cur_passage_id and passage_range[0] <= cur_q_num <= passage_range[1]) else None
        is_cloze_q = (sec_preview == 'cloze') or (pid_preview is not None and re.search(r'\(' + str(cur_q_num) + r'\)', ' '.join(cur_passage_lines) + ' ' + passages.get(pid_preview, '')))

        if not opts or any(not o for o in opts) or (not stem and not is_cloze_q):
            cur_q_num = None
            cur_q_stem = []
            cur_q_opts = []
            in_options = False
            cur_inline_ans = None
            return

        if not stem and is_cloze_q:
            stem = f'Parçada ({cur_q_num}) numaralı boşluğa uygun düşen sözcük veya ifadeyi bulunuz.'

        # Determine answer
        ans_letter = cur_inline_ans or ans_key.get(cur_q_num)
        key_src = 'official'
        if meta['dataset'] == 'kpds' and meta['year'] <= 2008 and kpds_keys and meta['examId'] in kpds_keys:
            entry = kpds_keys[meta['examId']]
            val = entry.get('answers', {}).get(str(cur_q_num))
            if isinstance(val, dict):
                key_src = val.get('keySource', entry.get('keySource', 'verified'))
            else:
                key_src = entry.get('keySource', 'verified')

        sec = classify_section(cur_q_num, cur_instr, expected_total, stem)
        if meta['dataset'] == 'kpds' and meta['year'] <= 2010:
            rsec = refine_kpds_section(cur_q_num, cur_instr, stem, opts)
            if rsec:
                sec = rsec
        # Extra safety for all exams: translation detection
        if sec not in ('reading', 'cloze', 'irrelevant') and (is_turkish_text(stem) or sum(1 for o in opts if is_turkish_text(o)) >= 3):
            sec = 'translation'

        pid = cur_passage_id if (cur_passage_id and passage_range[0] <= cur_q_num <= passage_range[1]) else None
        if pid and sec not in ('cloze', 'reading'):
            sec = 'cloze' if re.search(r'\(\d{1,2}\)\s*----', passages.get(pid, '')) else 'reading'

        correct_idx = ('ABCDE'.index(ans_letter) if ans_letter in ('A', 'B', 'C', 'D', 'E') else -1)
        q_obj = {
            'id': f"{meta['dataset']}-q-{meta['examId']}-{cur_q_num:03d}",
            'source': meta['dataset'],
            'examId': meta['examId'],
            'examTitle': meta['title'],
            'number': cur_q_num,
            'section': sec,
            'passageId': pid,
            'question': stem,
            'options': opts,
            'correctIndex': correct_idx,
            'answer': opts[correct_idx] if 0 <= correct_idx < 5 else '',
            'keySource': key_src,
        }
        questions.append(q_obj)

        cur_q_num = None
        cur_q_stem = []
        cur_q_opts = []
        in_options = False
        cur_inline_ans = None

    i = 0
    while i < len(lines):
        ln = lines[i]

        # Inline correct answer line in %10 booklets (allow stray watermark prefix like "ye DOĞRU CEVAP: C")
        mdc = DOGRU_CEVAP_RE.search(ln)
        if mdc:
            cur_inline_ans = mdc.group(1).upper()
            i += 1
            continue

        # Check instruction header (may span 2-3 lines)
        mi = INSTR_RE.match(ln)
        if mi:
            flush_question()
            flush_passage()
            r1, r2 = int(mi.group(1)), int(mi.group(2))
            cur_instr_range = (r1, r2)
            instr_buf = [ln]
            # Absorb continuation lines of the instruction (ending in bulunuz., cevaplayınız., space., passage., etc.)
            while i + 1 < len(lines):
                nxt = lines[i + 1]
                if QUESTION_START_RE.match(nxt) or INSTR_RE.match(nxt):
                    break
                if len(instr_buf) >= 3:
                    break
                if re.search(r'(bulunuz\.|cevaplayınız\.|seçiniz\.|bozmaktadır\?|bozan cümleyi|space\.|questions\.|passage\.|sentence\.|dialogue\.|meaning\.)', instr_buf[-1], re.I):
                    break
                instr_buf.append(nxt)
                i += 1
            cur_instr = ' '.join(instr_buf)
            # Check if this section has a shared passage (Cloze or Reading)
            low_instr = cur_instr.lower()
            is_cloze_hdr = (
                any(k in low_instr for k in ('parçada numaralanmış', 'parçada numaralan-', 'numbered blanks', 'numbered spaces', 'fill the space in', 'in the passage'))
                or ((r1, r2) in ((15, 19), (20, 24), (16, 20), (21, 25), (17, 21), (22, 26)) and (r2 - r1 == 4))
            )
            is_reading_hdr = (
                any(k in low_instr for k in ('parçaya göre', 'read the passage', 'answer these questions', 'aşağıdaki parçaya göre', 'answer questions'))
            )
            if is_cloze_hdr or is_reading_hdr:
                passage_counter += 1
                cur_passage_id = f"{meta['examId']}-p{passage_counter}"
                cur_passage_lines = []
                collecting_passage = True
                passage_range = (r1, r2)
            else:
                cur_passage_id = None
                collecting_passage = False
                passage_range = (0, 0)
            i += 1
            continue

        # Check question start: "12. ..." (guard against abbreviations/years like "1990. In ...")
        mq = QUESTION_START_RE.match(ln)
        if mq:
            qnum = int(mq.group(1))
            rest = mq.group(2).strip()
            is_valid_qnum = (1 <= qnum <= expected_total)
            # Avoid false splits on numbers like "19." inside a passage when not in range or when text starts lowercase
            if collecting_passage and cur_passage_lines:
                # Start of first question ends passage collection
                if passage_range[0] <= qnum <= passage_range[1]:
                    flush_passage()
                else:
                    is_valid_qnum = False
            elif collecting_passage and not cur_passage_lines:
                # In %10 booklets, numbered stub like "17." with no passage yet
                if is_sample and not rest:
                    is_valid_qnum = True
                    collecting_passage = False
                elif qnum == passage_range[0]:
                    # Sometimes passage came AFTER or no passage in %10 stub
                    collecting_passage = False
            # Guard against mid-sentence numbers like "20. century" or "1. It" right after incomplete stem without options
            if is_valid_qnum and cur_q_num is not None and not in_options and not is_sample:
                # If previous question had NO options yet, check if this is truly a new question (qnum == cur_q_num + 1 or close)
                if not (cur_q_num < qnum <= cur_q_num + 10):
                    is_valid_qnum = False
            if is_valid_qnum and cur_q_num is not None and not in_options and qnum == cur_q_num:
                is_valid_qnum = False
            # Ensure out-of-order stray numbers inside options don't break a question
            if is_valid_qnum and in_options and cur_q_num is not None:
                if not (cur_q_num < qnum <= expected_total) or (qnum > cur_q_num + 8 and not is_sample):
                    is_valid_qnum = False

            if is_valid_qnum:
                flush_question()
                cur_q_num = qnum
                cur_q_stem = []
                cur_q_opts = []
                in_options = False
                cur_inline_ans = None
                if rest:
                    # Check if option A) is already on this line
                    if re.match(r'^A\)\s*', rest) or re.search(r'\sA\)\s*', rest):
                        m_a = re.search(r'(?:^|\s)A\)\s*', rest)
                        if m_a.start() > 0:
                            cur_q_stem.append(rest[:m_a.start()].strip())
                        cur_q_opts.append(rest[m_a.start():].strip())
                        in_options = True
                    else:
                        cur_q_stem.append(rest)
                i += 1
                continue

        # Route line to passage, options, or question stem
        if collecting_passage:
            # Guard: skip stray short header lines like "16. – 20." if any
            cur_passage_lines.append(ln)
            i += 1
            continue

        if cur_q_num is not None:
            if not in_options and (re.match(r'^A\)\s*', ln) or (len(cur_q_stem) > 0 and re.search(r'(?:^|\s)A\)\s*\S', ln) and re.search(r'(?:^|\s)B\)\s*', ln))):
                m_a = re.search(r'(?:^|\s)A\)\s*', ln)
                if m_a.start() > 0:
                    cur_q_stem.append(ln[:m_a.start()].strip())
                cur_q_opts.append(ln[m_a.start():].strip())
                in_options = True
            elif in_options:
                cur_q_opts.append(ln)
            else:
                cur_q_stem.append(ln)
        i += 1

    flush_question()
    flush_passage()

    # Deduplicate any question numbers within same exam (keep the cleanest one with options & answer)
    by_num = {}
    for q in questions:
        n = q['number']
        if n not in by_num:
            by_num[n] = q
        else:
            if by_num[n]['correctIndex'] < 0 and q['correctIndex'] >= 0:
                by_num[n] = q
    questions_clean = [by_num[n] for n in sorted(by_num)]

    # Keep only passages actually referenced by questions
    used_pids = {q['passageId'] for q in questions_clean if q['passageId']}
    passages_clean = {k: v for k, v in passages.items() if k in used_pids}

    # Verify passage links: if a passageId isn't in passages_clean, clear it
    for q in questions_clean:
        if q['passageId'] and q['passageId'] not in passages_clean:
            q['passageId'] = None

    return {
        'exam': {
            'id': meta['examId'],
            'source': meta['dataset'],
            'title': meta['title'],
            'date': meta['date'],
            'year': meta['year'],
            'term': meta['term'],
            'isSample10Pct': meta['sample'],
            'expectedTotal': expected_total,
            'questionCount': len(questions_clean),
            'answeredCount': sum(1 for q in questions_clean if 0 <= q['correctIndex'] < 5),
        },
        'passages': passages_clean,
        'questions': questions_clean,
    }


def collect_unique_pdfs():
    seen_md5 = {}
    selected = []
    skipped = []
    for fn in sorted(os.listdir(PDF_DIR)):
        if not fn.endswith('.pdf'):
            continue
        if fn in SKIP_EXACT_FILES:
            skipped.append((fn, 'explicit skip (subset/corrupt)'))
            continue
        path = os.path.join(PDF_DIR, fn)
        h = md5_file(path)
        if h in seen_md5:
            skipped.append((fn, f'exact duplicate of {seen_md5[h]}'))
            continue
        seen_md5[h] = fn
        meta = EXAM_META.get(fn)
        if not meta:
            skipped.append((fn, 'missing EXAM_META entry'))
            continue
        selected.append((fn, path, meta))
    return selected, skipped


def dump_all():
    os.makedirs(DUMP_DIR, exist_ok=True)
    kpds_keys = {}
    if os.path.exists(KPDS_KEYS_PATH):
        with open(KPDS_KEYS_PATH, 'r', encoding='utf-8') as f:
            kpds_keys = json.load(f)

    selected, skipped = collect_unique_pdfs()
    print(f'Selected {len(selected)} unique readable PDFs, skipped {len(skipped)}:')
    for fn, reason in skipped:
        print(f'  SKIP: {fn} ({reason})')

    all_data = {'yds': {'exams': [], 'passages': {}, 'questions': []}, 'kpds': {'exams': [], 'passages': {}, 'questions': []}}
    for fn, path, meta in selected:
        parsed = parse_exam_pdf(path, meta, kpds_keys=kpds_keys)
        ds = meta['dataset']
        all_data[ds]['exams'].append(parsed['exam'])
        all_data[ds]['passages'].update(parsed['passages'])
        all_data[ds]['questions'].extend(parsed['questions'])
        ex = parsed['exam']
        flag = '' if (ex['isSample10Pct'] or ex['questionCount'] >= ex['expectedTotal'] * 0.95) else '  <-- LOW!'
        ans_flag = '' if ex['answeredCount'] == ex['questionCount'] else f'  <-- UNANSWERED: {ex["questionCount"] - ex["answeredCount"]}'
        print(f'  [{ds.upper()}] {ex["id"]:14s} | {ex["questionCount"]:3d}/{ex["expectedTotal"]:3d} Qs | {ex["answeredCount"]:3d} ans | {len(parsed["passages"]):2d} pass | {fn}{flag}{ans_flag}')

    for ds in ('yds', 'kpds'):
        # Sort exams newest first
        all_data[ds]['exams'].sort(key=lambda e: (e['year'], e['id']), reverse=True)
        out_path = os.path.join(DUMP_DIR, f'{ds}_raw.json')
        with open(out_path, 'w', encoding='utf-8') as f:
            json.dump(all_data[ds], f, ensure_ascii=False, indent=2)
        print(f'Wrote {out_path}: {len(all_data[ds]["exams"])} exams, {len(all_data[ds]["questions"])} Qs, {len(all_data[ds]["passages"])} passages')

    # Print section distribution
    for ds in ('yds', 'kpds'):
        sc = Counter(q['section'] for q in all_data[ds]['questions'])
        print(f'  {ds.upper()} sections:', dict(sc))


def clean_option_term(opt):
    """Normalize a vocab/cloze option into a clean lemma or phrasal verb."""
    s = clean_text(opt).strip('.,;:!?"\'()[]').lower()
    # Skip Turkish options, blanks, or long clauses
    if not s or is_turkish_text(s) or '/' in s:
        return None
    toks = s.split()
    if len(toks) == 1:
        w = toks[0]
        if not w.isalpha() or len(w) < 3:
            return None
        return lemmatize(w), 'Soru Şıkkı'
    if 2 <= len(toks) <= 3 and all(t.isalpha() for t in toks):
        # Likely phrasal verb / prepositional phrase (e.g. "bring about", "stem from", "carry out", "result in")
        particles = {'up', 'down', 'in', 'out', 'on', 'off', 'over', 'away', 'back', 'about', 'after', 'along', 'apart', 'around', 'aside', 'by', 'for', 'from', 'into', 'of', 'through', 'to', 'with', 'against', 'upon'}
        if toks[-1] in particles or toks[1] in particles:
            # Lemmatize first verb lightly if in past/ing
            v0 = lemmatize(toks[0])
            if v0 in STOPWORDS_AND_BASIC and v0 not in ('put', 'get', 'take', 'give', 'go', 'come', 'make', 'look', 'turn', 'keep', 'hold', 'break', 'bring', 'call', 'carry', 'fall', 'pass', 'set', 'work', 'run', 'stand', 'cut', 'hand', 'pick', 'point', 'pull', 'show', 'step', 'wipe', 'wear', 'draw', 'drop', 'find', 'grow', 'leave', 'live', 'meet', 'pay', 'read', 'send', 'sink', 'sort', 'take', 'throw', 'wash', 'write'):
                return None
            return f'{v0} {" ".join(toks[1:])}', 'Phrasal Verb'
    return None


def build_sentence_index(ds_data):
    """Pre-index clean sentences & vocab-answer sentences for O(1) example lookup."""
    vocab_by_term = {}
    sent_by_token = defaultdict(list)
    all_passages_sents = []

    def add_sent(sent):
        if len(sent) < 35 or len(sent) > 180 or is_turkish_text(sent) or '----' in sent:
            return
        all_passages_sents.append(sent)
        for tok in set(re.findall(r'[a-z]{3,}', sent.lower())):
            lem = lemmatize(tok)
            if len(sent_by_token[lem]) < 6:
                sent_by_token[lem].append(sent)
            if tok != lem and len(sent_by_token[tok]) < 6:
                sent_by_token[tok].append(sent)

    for q in ds_data['questions']:
        if q['section'] in ('vocab', 'cloze') and q['correctIndex'] >= 0:
            ans_low = q['answer'].lower().strip()
            filled = clean_text(re.sub(r'\(\d{1,2}\)\s*----|\-{3,}', q['answer'], q['question'], count=1))
            if 35 <= len(filled) <= 175 and not is_turkish_text(filled):
                vocab_by_term.setdefault(ans_low, filled)
                vocab_by_term.setdefault(lemmatize(ans_low), filled)
        if q['section'] in ('vocab', 'grammar', 'sentence', 'restatement') and not is_turkish_text(q['question']):
            add_sent(clean_text(q['question']))

    for ptext in ds_data['passages'].values():
        for sent in re.split(r'(?<=[.!?])\s+', ptext):
            add_sent(clean_text(sent))

    return vocab_by_term, sent_by_token, all_passages_sents


def fast_example_for_term(term, vocab_by_term, sent_by_token, is_phrasal=False):
    low = term.lower()
    if low in vocab_by_term:
        return vocab_by_term[low]
    if is_phrasal:
        parts = low.split()
        cands = sent_by_token.get(lemmatize(parts[0]), [])
        pat = re.compile(r'\b' + re.escape(parts[0]) + r'(?:s|es|ed|ing|d)?\s+' + r'\s+'.join(re.escape(p) for p in parts[1:]) + r'\b', re.I)
        for s in cands:
            if pat.search(s):
                return s
        return cands[0] if cands else ''
    cands = sent_by_token.get(low, [])
    if not cands:
        return ''
    cands_sorted = sorted(cands, key=lambda s: abs(len(s) - 100))
    return cands_sorted[0]


def build_vocab_for_dataset(ds, ds_data, tr_dict=None, target_total=1800):
    """Build dual-layer frequency-ranked vocabulary list for one dataset (yds or kpds)."""
    # Layer 1: Soru Şıkkı & Phrasal Verb from vocab questions (1-6) and single/phrasal cloze options
    layer1_terms = {}  # term -> 'Soru Şıkkı' | 'Phrasal Verb'
    layer1_exam_sets = defaultdict(set)
    layer1_opt_counts = Counter()

    for q in ds_data['questions']:
        if q['section'] == 'vocab' or (q['section'] == 'cloze' and all(len(o.split()) <= 3 for o in q['options'])):
            # Skip pure preposition / conjunction / pronoun cloze sets
            if q['section'] == 'cloze':
                first_toks = {o.lower().strip() for o in q['options']}
                gram_words = {'in', 'on', 'at', 'by', 'for', 'with', 'from', 'to', 'of', 'into', 'over', 'under', 'through', 'between', 'among', 'about', 'after', 'before', 'since', 'until', 'while', 'although', 'however', 'therefore', 'moreover', 'because', 'unless', 'whereas', 'despite', 'if', 'as', 'which', 'that', 'who', 'where', 'when', 'whose', 'whom', 'his', 'her', 'its', 'their', 'our', 'this', 'these', 'those'}
                if len(first_toks & gram_words) >= 3:
                    continue
            for opt in q['options']:
                parsed = clean_option_term(opt)
                if not parsed:
                    continue
                term, cat = parsed
                # Ignore ultra-basic single words that snuck in
                if cat == 'Soru Şıkkı' and (term in STOPWORDS_AND_BASIC or term in PROPER_NOUN_SKIP or term not in EN_DICT):
                    continue
                # Ignore malformed phrasal verbs
                if cat == 'Phrasal Verb' and (len(term) < 5 or term.split()[0] not in EN_DICT):
                    continue
                layer1_opt_counts[term] += 1
                layer1_exam_sets[term].add(q['examId'])
                if term not in layer1_terms or cat == 'Phrasal Verb':
                    layer1_terms[term] = cat

    # Layer 2: Lemmatized academic content words across all English stems, options, and passages
    corpus_counts = Counter()
    corpus_exam_sets = defaultdict(set)
    cap_counts = Counter()
    lower_counts = Counter()

    def scan_text(text, exam_id):
        if not text or is_turkish_text(text):
            return
        # Track capitalized vs lowercase to exclude proper nouns
        for m in re.finditer(r'\b([A-Za-z][a-zA-Z]{2,})\b', text):
            raw = m.group(1)
            low = raw.lower()
            if raw[0].isupper() and m.start() > 0:
                prev = text[max(0, m.start() - 2):m.start()]
                if not re.search(r'[.!?]\s*$', prev):
                    cap_counts[low] += 1
                else:
                    lower_counts[low] += 1
            else:
                lower_counts[low] += 1
            lem = lemmatize(low)
            if len(lem) < 4 or not lem.isalpha():
                continue
            if lem in STOPWORDS_AND_BASIC or lem in PROPER_NOUN_SKIP:
                continue
            if lem not in EN_DICT:
                continue
            corpus_counts[lem] += 1
            corpus_exam_sets[lem].add(exam_id)

    for q in ds_data['questions']:
        ex_id = q['examId']
        if q['section'] != 'translation':
            scan_text(q['question'], ex_id)
            for opt in q['options']:
                scan_text(opt, ex_id)
        else:
            # For translation questions, scan only English text
            if not is_turkish_text(q['question']):
                scan_text(q['question'], ex_id)
            for opt in q['options']:
                if not is_turkish_text(opt):
                    scan_text(opt, ex_id)
    for pid, ptext in ds_data['passages'].items():
        # pid format: "<examId>-p<n>"
        ex_id = pid.rsplit('-p', 1)[0]
        scan_text(ptext, ex_id)

    # Count phrasal verb appearances across corpus too
    phrasal_corpus_counts = Counter()
    all_english_chunks = []
    for q in ds_data['questions']:
        if q['section'] != 'translation' or not is_turkish_text(q['question']):
            all_english_chunks.append((q['examId'], q['question']))
    for pid, ptext in ds_data['passages'].items():
        all_english_chunks.append((pid.rsplit('-p', 1)[0], ptext))

    for term, cat in layer1_terms.items():
        if cat == 'Phrasal Verb':
            parts = term.split()
            pat = re.compile(r'\b' + re.escape(parts[0]) + r'(?:s|es|ed|ing|d)?\s+' + r'\s+'.join(re.escape(p) for p in parts[1:]) + r'\b', re.I)
            for ex_id, ch in all_english_chunks:
                hits = len(pat.findall(ch))
                if hits:
                    phrasal_corpus_counts[term] += hits
                    layer1_exam_sets[term].add(ex_id)

    # Merge Layer 1 + top Layer 2
    entries = []
    seen = set()
    for term, cat in layer1_terms.items():
        if cat == 'Phrasal Verb':
            freq = layer1_opt_counts[term] + phrasal_corpus_counts[term]
        else:
            freq = max(layer1_opt_counts[term], corpus_counts[term] + layer1_opt_counts[term])
            # Avoid double counting exact option occurrence: corpus_counts already includes options, so use corpus_counts
            freq = max(layer1_opt_counts[term], corpus_counts[term])
        ex_cnt = len(layer1_exam_sets[term] | corpus_exam_sets.get(term, set()))
        entries.append({'word': term, 'category': cat, 'freq': int(freq), 'examCount': int(max(1, ex_cnt)), 'optCount': int(layer1_opt_counts[term])})
        seen.add(term)

    # Add Layer 2 academic words (skip proper nouns that are mostly capitalized)
    layer2_candidates = []
    for lem, cnt in corpus_counts.items():
        if lem in seen:
            continue
        # Proper noun check: if capitalized > 80% of mid-sentence appearances, skip
        tot_case = cap_counts[lem] + lower_counts[lem]
        if tot_case >= 3 and (cap_counts[lem] / tot_case) > 0.78:
            continue
        if cnt < 3:
            continue
        layer2_candidates.append((cnt, len(corpus_exam_sets[lem]), lem))
    layer2_candidates.sort(key=lambda x: (-x[0], -x[1], x[2]))

    need_l2 = max(0, target_total - len(entries))
    for cnt, ex_cnt, lem in layer2_candidates[:need_l2]:
        entries.append({'word': lem, 'category': 'Akademik Metin', 'freq': int(cnt), 'examCount': int(max(1, ex_cnt)), 'optCount': 0})

    # Sort strictly descending by frequency (tie-break: Layer 1 first, examCount desc, alpha)
    cat_prio = {'Phrasal Verb': 0, 'Soru Şıkkı': 1, 'Akademik Metin': 2}
    entries.sort(key=lambda e: (-e['freq'], -e['examCount'], cat_prio.get(e['category'], 9), e['word']))

    # Cap gently if Layer 1 itself exceeded target_total? Keep ALL Layer 1 + top Layer 2 up to target_total
    # Assign 50-word frequency packages (unit 1..N)
    packs = []
    total = len(entries)
    pack_size = 50
    num_packs = math.ceil(total / pack_size)
    for p in range(num_packs):
        chunk = entries[p * pack_size:(p + 1) * pack_size]
        lo = p * pack_size + 1
        hi = p * pack_size + len(chunk)
        packs.append({
            'unit': p + 1,
            'title': f'#{lo}–{hi} En Sık' if p == 0 else f'#{lo}–{hi}',
            'count': len(chunk),
            'minFreq': chunk[-1]['freq'],
            'maxFreq': chunk[0]['freq'],
        })

    vocab_by_term, sent_by_token, _ = build_sentence_index(ds_data)
    out_words = []
    for idx, e in enumerate(entries, start=1):
        unit = ((idx - 1) // pack_size) + 1
        is_pv = (e['category'] == 'Phrasal Verb')
        meaning = (tr_dict or {}).get(e['word'], '').strip() if tr_dict else ''
        example = fast_example_for_term(e['word'], vocab_by_term, sent_by_token, is_phrasal=is_pv)
        out_words.append({
            'id': f'{ds}-w-{idx:04d}',
            'unit': unit,
            'category': e['category'],
            'word': e['word'],
            'meaning': meaning,
            'example': example,
            'freq': e['freq'],
            'examCount': e['examCount'],
        })
    return packs, out_words


def dump_vocab_candidates():
    os.makedirs(DUMP_DIR, exist_ok=True)
    tr_dict = {}
    if os.path.exists(TR_DICT_PATH):
        with open(TR_DICT_PATH, 'r', encoding='utf-8') as f:
            tr_dict = json.load(f)

    union = set()
    for ds, target in (('yds', 1800), ('kpds', 1650)):
        with open(os.path.join(DUMP_DIR, f'{ds}_raw.json'), 'r', encoding='utf-8') as f:
            ds_data = json.load(f)
        packs, words = build_vocab_for_dataset(ds, ds_data, tr_dict=tr_dict, target_total=target)
        out = os.path.join(DUMP_DIR, f'{ds}_vocab.json')
        with open(out, 'w', encoding='utf-8') as f:
            json.dump({'packs': packs, 'words': words}, f, ensure_ascii=False, indent=2)
        c = Counter(w['category'] for w in words)
        missing = [w['word'] for w in words if not w['meaning']]
        union.update(w['word'] for w in words)
        print(f'{ds.upper()} vocab: {len(words)} words, {len(packs)} packs | {dict(c)} | missing TR: {len(missing)}')
        print(f'  Top 15:', [(w['word'], w['freq'], w['category']) for w in words[:15]])

    missing_union = sorted(w for w in union if not tr_dict.get(w, '').strip())
    with open(os.path.join(DUMP_DIR, 'missing_tr_words.json'), 'w', encoding='utf-8') as f:
        json.dump(missing_union, f, ensure_ascii=False, indent=2)
    print(f'Total unique words across YDS+KPDS: {len(union)}, missing TR translations: {len(missing_union)}')


def emit_words_js(ds, packs, words):
    var_prefix = ds.upper()
    deck_id = f'{ds}-en'
    tuples = [[w['id'], w['unit'], w['category'], w['word'], w['meaning'], w['example'], w['freq'], w['examCount']] for w in words]
    content = f"""/**
 * js/data/{ds}-words.js - {var_prefix} Frekans Sıralı Akademik Kelime Havuzu
 * scripts/extract_yds_kpds.py tarafından otomatik üretilmiştir.
 * UMD format: tarayıcıda window.{var_prefix}_PACKS / window.{var_prefix}_WORDS
 */
(function (root, factory) {{
  if (typeof define === 'function' && define.amd) {{
    define([], factory);
  }} else if (typeof module === 'object' && module.exports) {{
    module.exports = factory();
  }} else {{
    const api = factory();
    root.{var_prefix}_PACKS = api.{var_prefix}_PACKS;
    root.{var_prefix}_WORDS = api.{var_prefix}_WORDS;
  }}
}}(typeof self !== 'undefined' ? self : this, function () {{
  'use strict';

  const {var_prefix}_PACKS = {json.dumps(packs, ensure_ascii=False, separators=(',', ':'))};
  const RAW = {json.dumps(tuples, ensure_ascii=False, separators=(',', ':'))};
  const {var_prefix}_WORDS = RAW.map(function (r) {{
    return {{
      id: r[0],
      deckId: '{deck_id}',
      unit: r[1],
      category: r[2],
      word: r[3],
      meaning: r[4],
      example: r[5],
      freq: r[6],
      examCount: r[7],
      favorite: false,
      note: ''
    }};
  }});

  return {{ {var_prefix}_PACKS, {var_prefix}_WORDS }};
}}));
"""
    path = os.path.join(DATA_DIR, f'{ds}-words.js')
    with open(path, 'w', encoding='utf-8') as f:
        f.write(content)
    print(f'Wrote {path} ({os.path.getsize(path) / 1024:.1f} KB, {len(words)} words)')


def emit_exam_js(ds, ds_data):
    var_name = f'{ds.upper()}_EXAM_DATA'
    payload = {
        'exams': ds_data['exams'],
        'passages': ds_data['passages'],
        'questions': ds_data['questions'],
    }
    content = f"""/**
 * js/data/{ds}-exam.js - {ds.upper()} Çıkmış Sınavlar, Ortak Metinler ve Sorular
 * scripts/extract_yds_kpds.py tarafından otomatik üretilmiştir.
 */
(function (root, factory) {{
  if (typeof define === 'function' && define.amd) {{
    define([], factory);
  }} else if (typeof module === 'object' && module.exports) {{
    module.exports = factory();
  }} else {{
    root.{var_name} = factory();
  }}
}}(typeof self !== 'undefined' ? self : this, function () {{
  'use strict';
  return {json.dumps(payload, ensure_ascii=False, separators=(',', ':'))};
}}));
"""
    path = os.path.join(DATA_DIR, f'{ds}-exam.js')
    with open(path, 'w', encoding='utf-8') as f:
        f.write(content)
    print(f'Wrote {path} ({os.path.getsize(path) / 1024:.1f} KB, {len(ds_data["exams"])} exams, {len(ds_data["questions"])} Qs, {len(ds_data["passages"])} passages)')


def build_js():
    dump_all()
    tr_dict = {}
    if os.path.exists(TR_DICT_PATH):
        with open(TR_DICT_PATH, 'r', encoding='utf-8') as f:
            tr_dict = json.load(f)
    os.makedirs(DATA_DIR, exist_ok=True)
    for ds, target in (('yds', 1800), ('kpds', 1650)):
        with open(os.path.join(DUMP_DIR, f'{ds}_raw.json'), 'r', encoding='utf-8') as f:
            ds_data = json.load(f)
        packs, words = build_vocab_for_dataset(ds, ds_data, tr_dict=tr_dict, target_total=target)
        emit_words_js(ds, packs, words)
        emit_exam_js(ds, ds_data)


def verify_js():
    node_script = r"""
const path = require('path');
const dataDir = process.argv[1];
let errors = 0;

for (const ds of ['yds', 'kpds']) {
  const wMod = require(path.join(dataDir, ds + '-words.js'));
  const eMod = require(path.join(dataDir, ds + '-exam.js'));
  const words = wMod[ds.toUpperCase() + '_WORDS'];
  const packs = wMod[ds.toUpperCase() + '_PACKS'];

  // Check words
  let prevFreq = Infinity;
  let emptyMeaning = 0;
  let badFreq = 0;
  for (const w of words) {
    if (!w.meaning || !w.meaning.trim()) emptyMeaning++;
    if (!w.freq || w.freq <= 0 || w.freq > prevFreq) badFreq++;
    prevFreq = w.freq;
  }
  console.log(`[VERIFY ${ds.toUpperCase()} WORDS] count=${words.length} packs=${packs.length} emptyMeaning=${emptyMeaning} orderErrors=${badFreq}`);
  if (emptyMeaning > 0 || badFreq > 0) errors++;

  // Check exam data
  let badOpts = 0, badAns = 0, badPassage = 0, emptyStem = 0;
  for (const q of eMod.questions) {
    if (!q.question || !q.question.trim()) emptyStem++;
    if (!Array.isArray(q.options) || q.options.length !== 5 || q.options.some(o => !o || !o.trim())) badOpts++;
    if (!(q.correctIndex >= 0 && q.correctIndex <= 4)) badAns++;
    if (q.passageId && !eMod.passages[q.passageId]) badPassage++;
  }
  console.log(`[VERIFY ${ds.toUpperCase()} EXAM] exams=${eMod.exams.length} Qs=${eMod.questions.length} passages=${Object.keys(eMod.passages).length} emptyStem=${emptyStem} badOpts=${badOpts} badAns=${badAns} badPassage=${badPassage}`);
  if (emptyStem || badOpts || badAns || badPassage) errors++;
}

if (errors > 0) {
  console.error('VERIFICATION FAILED with', errors, 'error group(s).');
  process.exit(1);
}
console.log('VERIFICATION PASSED!');
"""
    res = subprocess.run(['node', '-e', node_script, DATA_DIR], capture_output=True, text=True)
    print(res.stdout, end='')
    if res.stderr:
        print(res.stderr, end='', file=sys.stderr)
    sys.exit(res.returncode)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--dump', action='store_true', help='Extract PDFs to /tmp/yds_extract/*_raw.json')
    ap.add_argument('--dump-vocab', action='store_true', help='Generate vocab lists & missing_tr_words.json')
    ap.add_argument('--build', action='store_true', help='Emit js/data/{yds,kpds}-{words,exam}.js')
    ap.add_argument('--verify', action='store_true', help='Verify generated JS files via Node')
    args = ap.parse_args()

    if args.dump:
        dump_all()
    if args.dump_vocab:
        dump_vocab_candidates()
    if args.build:
        build_js()
    if args.verify:
        verify_js()
    if not (args.dump or args.dump_vocab or args.build or args.verify):
        build_js()
        verify_js()


if __name__ == '__main__':
    main()
