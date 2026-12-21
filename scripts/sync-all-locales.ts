import fs from 'fs';
import path from 'path';

const LOCALES_DIR = path.resolve(process.cwd(), 'src/i18n/locales');

const extraTranslations: Record<string, Record<string, any>> = {
  it: {
    welcome: { snowyTitle: "Sample Alpine Lodge Snowy Mountains" },
    footer: { location: "Byron Bay, NSW & Thredbo, NSW, Australia" },
    properties: {
      coastal: {
        tagline: "Suite sul Mare Subtropicali & Piscine Private Immerse nella Natura",
        description: "Situato sulle scogliere di Byron Bay, il Sample Coastal Resort offre suite spaziose con terrazze in teak, piscine private e accesso riservato alla spiaggia."
      },
      alpine: {
        tagline: "Chalet in Legno Alpini & Camini in Pietra nelle Snowy Mountains",
        description: "Nelle Snowy Mountains, il Sample Alpine Lodge offre chalet con camini a legna in pietra e vasche idromassaggio all'aperto."
      }
    },
    amenities: {
      heatedSkiStorage: "Deposito Sci Riscaldato",
      undergroundParking: "Parcheggio Sotterraneo Riservato",
      minibar: "Minibar Gourmet Incluso",
      heatedPlungePool: "Piscina Privata Riscaldata"
    },
    search: {
      checkRatesAvailability: "Verifica Tariffe e Disponibilità",
      availableAccommodations: "Sistemazioni Disponibili",
      showingStay: "Mostra disponibilità per {{count}} notte",
      showingStay_plural: "Mostra disponibilità per {{count}} notti",
      selectedForCompare: "{{count}} sistemazioni selezionate per il confronto",
      roomTypeComparison: "Confronto Tipologie di Camere"
    },
    calendar: {
      title: "Calendario Prenotazioni & Assegnazioni Camere",
      subtitle: "Gestisci le assegnazioni e le date delle prenotazioni",
      reassignModal: "Riassegna Unità Camera",
      editDatesRoom: "Modifica Date & Assegnazione Camera"
    }
  },
  el: {
    welcome: { snowyTitle: "Sample Alpine Lodge Snowy Mountains" },
    properties: {
      coastal: {
        tagline: "Υποτροπικές Σουίτες με Ιδιωτική Πισίνα στο Byron Bay",
        description: "Στους βράχους του Byron Bay, το Sample Coastal Resort προσφέρει ευρύχωρες σουίτες με ιδιωτικές πισίνες και πρόσβαση στην παραλία."
      },
      alpine: {
        tagline: "Ορεινά Σαλέ με Πέτρινα Τζάκια στα Snowy Mountains",
        description: "Στα Snowy Mountains, το Sample Alpine Lodge διαθέτει σαλέ με πέτρινα τζάκια και εξωτερικά τζακούζι."
      }
    },
    amenities: {
      heatedSkiStorage: "Θερμαινόμενη Αποθήκη Εξοπλισμού Σκι",
      undergroundParking: "Υπόγειος Χώρος Στάθμευσης",
      minibar: "Gourmet Μίνι Μπαρ",
      heatedPlungePool: "Θερμαινόμενη Ιδιωτική Πισίνα"
    },
    search: {
      checkRatesAvailability: "Έλεγχος Τιμών & Διαθεσιμότητας",
      availableAccommodations: "Διαθέσιμα Δωμάτια",
      showingStay: "Εμφάνιση διαθεσιμότητας για {{count}} νύχτα",
      showingStay_plural: "Εμφάνιση διαθεσιμότητας για {{count}} νύχτες",
      selectedForCompare: "{{count}} επιλεγμένα δωμάτια για σύγκριση",
      roomTypeComparison: "Σύγκριση Τύπων Δωματίων"
    },
    calendar: {
      title: "Ημερολόγιο Κρατήσεων & Αναθέσεων Δωματίων",
      subtitle: "Διαχείριση αναθέσεων και ημερομηνιών κρατήσεων",
      reassignModal: "Επανανάθεση Μονάδας Δωματίου",
      editDatesRoom: "Επεξεργασία Ημερομηνιών & Δωματίου"
    }
  },
  hi: {
    properties: {
      coastal: {
        tagline: "बायलन बे में उपोष्णकटिबंधीय तटीय सूट और निजी पूल",
        description: "बायलन बे की चट्टानों पर स्थित, वेलरानो कोस्टल रिसॉर्ट निजी पूल और समुद्र तट तक पहुंच के साथ विशाल सूट प्रदान करता है।"
      },
      alpine: {
        tagline: "स्नोवी माउंटेन में ओपन स्टोन फायरप्लेस वाले एल्पाइन शैले",
        description: "स्नोवी माउंटेन में स्थित, वेलरानो एल्पाइन लॉज पत्थर के चूल्हे और हॉट टब वाले शैले प्रदान करता है।"
      }
    },
    amenities: {
      heatedSkiStorage: "हीटेड स्की स्टोरेज",
      undergroundParking: "सुरक्षित भूमिगत पार्किंग",
      minibar: "गॉरमेट मिनीबार शामिल",
      heatedPlungePool: "हीटेड प्राइवेट प्लंज पूल"
    },
    search: {
      checkRatesAvailability: "दरें और उपलब्धता जांचें",
      availableAccommodations: "उपलब्ध आवास",
      showingStay: "{{count}} रात के लिए उपलब्धता दर्शाई जा रही है",
      showingStay_plural: "{{count}} रातों के लिए उपलब्धता दर्शाई जा रही है",
      selectedForCompare: "तुलना के लिए {{count}} कमरे चुने गए",
      roomTypeComparison: "कमरों के प्रकार की तुलना"
    },
    calendar: {
      title: "आरक्षण कैलेंडर और कमरा आवंटन",
      subtitle: "कमरा आवंटन और बुकिंग तिथियां प्रबंधित करें",
      reassignModal: "कमरा इकाई पुनः आवंटित करें",
      editDatesRoom: "तिथियां और कमरा संपादित करें"
    }
  },
  pa: {
    properties: {
      coastal: {
        tagline: "ਬਾਇਰਨ ਬੇਅ ਵਿੱਚ ਸਬ-ਟ੍ਰੋਪੀਕਲ ਤੱਟਵਰਤੀ ਸੂਟ ਅਤੇ ਪ੍ਰਾਈਵੇਟ ਪੂਲ",
        description: "ਬਾਇਰਨ ਬੇਅ ਵਿੱਚ ਸਥਿਤ, ਵੇਲਰਾਨੋ ਕੋਸਟਲ ਰਿਜ਼ੋਰਟ ਵਿਸ਼ਾਲ ਸੂਟ ਅਤੇ ਪ੍ਰਾਈਵੇਟ ਪੂਲ ਪ੍ਰਦਾਨ ਕਰਦਾ ਹੈ।"
      },
      alpine: {
        tagline: "ਸਨੋਵੀ ਮਾਊਂਟੇਨਜ਼ ਵਿੱਚ ਖੁੱਲ੍ਹੇ ਪੱਥਰ ਦੇ ਚੁੱਲ੍ਹੇ ਵਾਲੇ ਐਲਪਾਈਨ ਛੱਤੜੀਆਂ",
        description: "ਸਨੋਵੀ ਮਾਊਂਟੇਨਜ਼ ਵਿੱਚ ਸਥਿਤ, ਵੇਲਰਾਨੋ ਐਲਪਾਈਨ ਲੌਜ ਪੱਥਰ ਦੇ ਚੁੱਲ੍ਹੇ ਵਾਲੀਆਂ ਛੱਤੜੀਆਂ ਪ੍ਰਦਾਨ ਕਰਦਾ ਹੈ।"
      }
    },
    amenities: {
      heatedSkiStorage: "ਹੀਟਡ ਸਕੀ ਸਟੋਰੇਜ",
      undergroundParking: "ਸੁਰੱਖਿਅਤ ਭੂਮੀਗਤ ਪਾਰਕਿੰਗ",
      minibar: "ਗੋਰਮੇਟ ਮਿਨੀਬਾਰ ਸ਼ਾਮਲ",
      heatedPlungePool: "ਹੀਟਡ ਪ੍ਰਾਈਵੇਟ ਪੂਲ"
    },
    search: {
      checkRatesAvailability: "ਦਰਾਂ ਅਤੇ ਉਪਲਬਧਤਾ ਦੀ ਜਾਂਚ ਕਰੋ",
      availableAccommodations: "ਉਪਲਬਧ ਠਾਹਰਾਂ",
      showingStay: "{{count}} ਰਾਤ ਲਈ ਉਪਲਬਧਤਾ",
      showingStay_plural: "{{count}} ਰਾਤਾਂ ਲਈ ਉਪਲਬਧਤਾ",
      selectedForCompare: "ਤੁਲਨਾ ਲਈ {{count}} ਕਮਰੇ ਚੁਣੇ ਗਏ",
      roomTypeComparison: "ਕਮਰਿਆਂ ਦੀ ਤੁਲਨਾ"
    },
    calendar: {
      title: "ਬੁਕਿੰਗ ਕੈਲੰਡਰ ਅਤੇ ਕਮਰਾ ਵੰਡ",
      subtitle: "ਕਮਰਾ ਵੰਡ ਅਤੇ ਬੁਕਿੰਗ ਮਿਤੀਆਂ ਦਾ ਪ੍ਰਬੰਧਨ ਕਰੋ",
      reassignModal: "ਕਮਰਾ ਮੁੜ ਵੰਡੋ",
      editDatesRoom: "ਮਿਤੀਆਂ ਅਤੇ ਕਮਰਾ ਸੋਧੋ"
    }
  },
  tl: {
    welcome: { snowyTitle: "Sample Alpine Lodge Snowy Mountains" },
    dining: { breakfast: "Chef-Prepared Organic na Almusal" },
    gallery: { g5Title: "Subtropical Garden Deluxe Room" },
    footer: { location: "Byron Bay, NSW & Thredbo, NSW, Australia" },
    properties: {
      coastal: {
        tagline: "Subtropical Coastal Suites & Pribadong Pool sa Byron Bay",
        description: "Nakatayo sa mga bangin ng Byron Bay, ang Sample Coastal Resort ay nag-aalok ng malalawak na suite na may pribadong pool."
      },
      alpine: {
        tagline: "Alpine Timber Chalets na may Batong Kalan sa Snowy Mountains",
        description: "Sa Snowy Mountains, ang Sample Alpine Lodge ay nag-aalok ng mga chalet na may kalan na bato at hot tub."
      }
    },
    amenities: {
      heatedSkiStorage: "Mainit na Imbakan ng Ski",
      undergroundParking: "Ligtas na Basement Parking",
      minibar: "Gourmet Minibar na Kasama",
      heatedPlungePool: "Mainit na Pribadong Pool"
    },
    search: {
      checkRatesAvailability: "Suriin ang mga Presyo at Availability",
      availableAccommodations: "Mga Available na Kwarto",
      showingStay: "Pinapakita ang availability para sa {{count}} gabi",
      showingStay_plural: "Pinapakita ang availability para sa {{count}} gabi",
      selectedForCompare: "{{count}} napiling kwarto para sa paghahambing",
      roomTypeComparison: "Paghahambing ng mga Uri ng Kwarto"
    },
    calendar: {
      title: "Kredensyal at Kalendaryo ng mga Reserbasyon",
      subtitle: "Pamahalaan ang mga takdang kwarto at petsa",
      reassignModal: "Muling Italaga ang Kwarto",
      editDatesRoom: "I-edit ang mga Petsa at Kwarto"
    }
  }
};

function deepMerge(target: any, source: any) {
  for (const key in source) {
    if (typeof source[key] === 'object' && source[key] !== null) {
      if (!target[key]) target[key] = {};
      deepMerge(target[key], source[key]);
    } else {
      target[key] = source[key];
    }
  }
}

function sync() {
  const locales = ['it', 'el', 'hi', 'pa', 'tl'];

  locales.forEach(locale => {
    const filePath = path.join(LOCALES_DIR, `${locale}.json`);
    if (fs.existsSync(filePath)) {
      const currentContent = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      const newLocaleData = extraTranslations[locale];
      if (newLocaleData) {
        deepMerge(currentContent, newLocaleData);
        fs.writeFileSync(filePath, JSON.stringify(currentContent, null, 2) + '\n', 'utf8');
        console.log(`Updated ${locale}.json extra translations.`);
      }
    }
  });
}

sync();
