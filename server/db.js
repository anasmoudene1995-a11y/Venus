const fs = require('fs');
const path = require('path');
const {
  SERVICES_META,
  ECG_SAMPLE_DATA_URL,
  buildActiveLabAlerts
} = require('./constants');

function sanitizeHtml(rawHtml) {
  if (!rawHtml) return '';
  return String(rawHtml)
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
    .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, '')
    .replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
}

function nowLabel() {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm} ${hh}h${min}`;
}

function ensureRichPatient(p) {
  if (!p.stayDay) p.stayDay = 'J1';
  if (!Array.isArray(p.labs) || p.labs.length === 0) {
    const isVigil = p.status === 'vigilance';
    p.labs = [
      {
        id: `${p.id}-l1`,
        label: '13/12 08h00',
        source: 'Manuel',
        values: { hb: 12.6, gb: isVigil ? 13.4 : 8.2, plq: 235, na: 139, k: 4.1, uree: 6.2, creat: isVigil ? 132 : 84, crp: isVigil ? 96 : 18, tp: 88, tca: 1.05, fib: 3.4, asat: 26, alat: 24, bili: 11, tropo: 10 }
      },
      {
        id: `${p.id}-l2`,
        label: '15/12 08h00',
        source: 'WhatsApp',
        values: { hb: 12.3, gb: isVigil ? 12.1 : 7.4, plq: 248, na: 140, k: 4.1, uree: 6.8, creat: isVigil ? 156 : 80, crp: isVigil ? 128 : 11, tp: 91, tca: 1.02, fib: 3.1, asat: 24, alat: 21, bili: 10, tropo: 9 }
      }
    ];
  }
  if (!Array.isArray(p.clinicalUpdates) || p.clinicalUpdates.length === 0) {
    p.clinicalUpdates = [
      {
        id: `${p.id}-c1`,
        time: p.time || 'Aujourd’hui 09h00',
        author: 'Dr MOUDENE Anas',
        note: p.updateNote || 'État clinique stable, poursuite de la surveillance.',
        noteHtml: '',
        attachments: []
      }
    ];
  }
  if (!Array.isArray(p.imaging) || p.imaging.length === 0) {
    p.imaging = [
      {
        id: `${p.id}-img1`,
        modality: 'Radiographie',
        title: 'Radiographie thoracique de référence',
        date: '14/12 10h00',
        author: 'Dr Alami (Radiologie)',
        source: 'PACS / CR validé',
        indication: `Bilan d’imagerie initial — ${p.dx}`,
        findings: 'Silhouette cardio-médiastinale de taille normale. Parenchyme pulmonaire clair, absence de foyer systématisé actif, culs-de-sac pleuraux libres.',
        conclusion: 'Examen thoracique sans anomalie pleuro-parenchymateuse aiguë évolutive.'
      }
    ];
  }
  return p;
}

function createDemoDb() {
  const patients = [
    // Urgences
    {
      id: 'u1', serviceId: 'urgences', bed: 'Salle 1', name: 'HADJALI Sofiane', age: 42, sex: 'H', stayDay: 'H4', status: 'critique',
      dx: 'Polytraumatisme thoraco-abdominal',
      alert: 'Lactates 4,6 mmol/L', time: 'Il y a 18 min',
      updateNote: 'Remplissage cristalloïdes 1000 mL en cours, TDM corps entier programmé.',
      labs: [
        { id: 'u1-l1', label: '15/12 06h30', source: 'Manuel', values: { hb: 9.8, gb: 14.2, plq: 164, na: 138, k: 4.5, uree: 6.1, creat: 112, tp: 62, tca: 1.28, fib: 1.8, ph: 7.28, paco2: 46, pao2: 72, lactates: 5.1 } },
        { id: 'u1-l2', label: '15/12 08h30', source: 'WhatsApp', values: { hb: 9.1, gb: 13.8, plq: 148, na: 139, k: 4.6, uree: 6.3, creat: 116, tp: 59, tca: 1.31, fib: 1.7, ph: 7.31, paco2: 43, pao2: 81, lactates: 4.8 } },
        { id: 'u1-l3', label: '15/12 10h15', source: 'WhatsApp', values: { hb: 8.9, gb: 13.5, plq: 142, na: 139, k: 4.7, uree: 6.4, creat: 118, tp: 58, tca: 1.32, fib: 1.6, ph: 7.33, paco2: 41, pao2: 86, lactates: 4.6 } }
      ],
      clinicalUpdates: [
        { id: 'u1-c1', time: '15/12 10h20', author: 'Dr MOUDENE Anas', note: 'Remplissage cristalloïdes 1000 mL + Acide tranexamique 1 g IVL, TDM corps entier programmé.', noteHtml: '', attachments: [] },
        { id: 'u1-c2', time: '15/12 08h40', author: 'Dr MOUDENE Anas', note: 'Persistance d’une hyperlactatémie à 4,8 mmol/L et légère baisse de l’Hb. Groupe-RAI prélevé en urgence.', noteHtml: '', attachments: [] }
      ],
      imaging: [
        {
          id: 'u1-img1', modality: 'TDM / Scanner', title: 'Body-TDM (TDM corps entier injecté)',
          date: '15/12 09h45', author: 'Dr Berrada (Radiologie)', source: 'PACS / CR validé',
          indication: 'Bilan lésionnel initial d’un polytraumatisme à haute cinétique.',
          findings: 'Étage thoracique : contusion parenchymateuse basale gauche modérée sans pneumothorax.\nÉtage abdominal : lacération splénique grade II sans fuite active de produit de contraste. Lame d’hémopéritoine périsplénique de faible abondance.',
          conclusion: 'Contusion pulmonaire basale gauche + lacération splénique grade II sans saignement actif.'
        },
        {
          id: 'u1-img2', modality: 'Échographie / ETT', title: 'Échographie e-FAST au déchocage',
          date: '15/12 06h40', author: 'Dr MOUDENE Anas', source: 'Au lit du malade',
          indication: 'Recherche d’épanchement péritonéal, pleural ou péricardique à l’admission.',
          findings: 'Péricarde sec. Espaces pleuraux libres. Lame liquidienne anéchogène péri-splénique estimée à 12 mm.',
          conclusion: 'Lame d’épanchement périsplénique modérée, absence d’épanchement péricardique ou pleural compressif.'
        }
      ]
    },
    { id: 'u2', serviceId: 'urgences', bed: 'Salle 2', name: 'LEFEBVRE Nadia', age: 58, sex: 'F', stayDay: 'H6', status: 'vigilance', dx: 'Douleur thoracique atypique', alert: 'Tropo 48 ng/L ↑', time: 'Il y a 42 min', updateNote: 'ECG sans sus-décalage ST, 2e dosage troponine à H3.' },
    { id: 'u3', serviceId: 'urgences', bed: 'Salle 3', name: 'MERCIER Paul', age: 29, sex: 'H', stayDay: 'H3', status: 'stable', dx: 'Colique néphrétique fébrile', alert: null, time: 'Il y a 1 h 15', updateNote: 'Antalgie IV + antibiothérapie probabiliste débutée après ECBU.' },

    // Réanimation
    {
      id: 'r1', serviceId: 'reanimation', bed: 'Box 1', name: 'BENALI Karim', age: 64, sex: 'H', stayDay: 'J4', status: 'critique',
      dx: 'Choc septique à point de départ pulmonaire',
      alert: 'K+ 6,3 mmol/L ↑↑', time: 'Il y a 12 min',
      updateNote: 'Sevrage noradrénaline à 0,08 µg/kg/min. Correction hyperkaliémie (Gluconate Ca + Insuline-G30%).',
      labs: [
        { id: 'r1-l1', label: '12/12 07h30', source: 'Manuel', values: { hb: 11.4, gb: 18.6, plq: 210, na: 138, k: 4.3, uree: 14.2, creat: 168, crp: 245, pct: 14.2, tp: 68, tca: 1.24, fib: 5.8, asat: 64, alat: 52, bili: 19, tropo: 38, bnp: 1420, ph: 7.29, pao2: 71, paco2: 47, lactates: 3.9 } },
        { id: 'r1-l2', label: '13/12 07h15', source: 'WhatsApp', values: { hb: 11.0, gb: 16.4, plq: 195, na: 139, k: 4.9, uree: 16.5, creat: 192, crp: 196, pct: 9.8, tp: 71, tca: 1.18, fib: 5.4, asat: 52, alat: 46, bili: 17, tropo: 32, bnp: 1180, ph: 7.34, pao2: 79, paco2: 44, lactates: 2.6 } },
        { id: 'r1-l3', label: '14/12 07h20', source: 'WhatsApp', values: { hb: 10.7, gb: 13.8, plq: 186, na: 140, k: 5.4, uree: 18.0, creat: 214, crp: 128, pct: 5.1, tp: 74, tca: 1.12, fib: 4.7, asat: 43, alat: 39, bili: 15, tropo: 24, bnp: 890, ph: 7.37, pao2: 86, paco2: 42, lactates: 1.8 } },
        { id: 'r1-l4', label: '15/12 08h15', source: 'WhatsApp', values: { hb: 10.5, gb: 11.9, plq: 182, na: 141, k: 6.3, uree: 17.4, creat: 208, crp: 68, pct: 2.4, tp: 77, tca: 1.09, fib: 4.1, asat: 38, alat: 34, bili: 14, tropo: 19, bnp: 640, ph: 7.39, pao2: 92, paco2: 40, lactates: 1.3 } }
      ],
      clinicalUpdates: [
        {
          id: 'r1-c1', time: '15/12 08h30', author: 'Dr MOUDENE Anas',
          note: 'Sevrage progressif Noradrénaline (0,08 µg/kg/min). Hyperkaliémie à 6,3 mmol/L sur bilan WhatsApp du matin : Gluconate de Calcium 1 g IVL + Insuline 10 UI dans G30% + Kayexalate, contrôle K+ à H2.',
          noteHtml: '',
          attachments: [
            { id: 'att-ecg-1', name: 'ECG_Benali_1512_08h25.svg', kind: 'ECG', mime: 'image/svg+xml', url: ECG_SAMPLE_DATA_URL }
          ]
        },
        { id: 'r1-c2', time: '14/12 18h10', author: 'Dr MOUDENE Anas', note: 'Amélioration de l’hématose et décroissance franche de la CRP (128 mg/L) et des lactates (1,8). Descente FiO2 de 60% à 45%, PEP maintenue à 8.', noteHtml: '', attachments: [] },
        { id: 'r1-c3', time: '13/12 14h20', author: 'Dr MOUDENE Anas', note: 'Majoration de la créatinine à 192 µmol/L avec oligurie relative. Relance diurétique prudente au Furosémide après vérification volémie par ETT.', noteHtml: '', attachments: [] },
        { id: 'r1-c4', time: '12/12 09h00', author: 'Dr MOUDENE Anas', note: 'Antibiothérapie probabiliste par Pipéracilline-Tazobactam + Amikacine débutée après hémocultures et LBA. Noradrénaline à 0,25 µg/kg/min.', noteHtml: '', attachments: [] }
      ],
      imaging: [
        {
          id: 'r1-img1', modality: 'Radiographie', title: 'Radiographie thoracique au lit (face AP)',
          date: '15/12 07h00', author: 'Dr Alami (Radiologie)', source: 'PACS / CR validé',
          indication: 'Réévaluation du foyer pulmonaire basal droit et contrôle des dispositifs invasifs à J4.',
          findings: 'Sonde d’intubation trachéale en place, extrémité distale à 3,5 cm de la carène. Voie veineuse centrale jugulaire interne droite en projection atrio-cavale supérieure.\nRégression partielle de l’opacité alvéolaire systématisée du lobe inférieur droit comparativement au cliché du 13/12. Comblement minime du cul-de-sac pleural droit sans pneumothorax.',
          conclusion: 'Régression radiologique partielle de la pneumopathie basale droite. Dispositifs en bonne position, pas de pneumothorax.'
        },
        {
          id: 'r1-img2', modality: 'Échographie / ETT', title: 'Échocardiographie transthoracique (ETT)',
          date: '13/12 13h45', author: 'Dr MOUDENE Anas', source: 'Au lit du malade',
          indication: 'Évaluation hémodynamique devant majoration de la créatinine et oligurie relative.',
          findings: 'Ventricule gauche non dilaté, cinétique globale conservée avec FEVG estimée à 55-60 %. Profil mitral E/A < 1, E/e’ = 7. Ventricule droit non dilaté, TAPSE à 21 mm. VCI à 13 mm avec variabilité respiratoire > 18 %.',
          conclusion: 'Fonction systolique VG conservée sans surcharge droite. Précharge-dépendance probable justifiant prudence avant déplétion.'
        },
        {
          id: 'r1-img3', modality: 'TDM / Scanner', title: 'TDM thoracique injecté',
          date: '12/12 10h30', author: 'Dr Berrada (Radiologie)', source: 'PACS / CR validé',
          indication: 'Choc septique d’origine respiratoire, recherche d’abcédation ou d’embolie pulmonaire associée.',
          findings: 'Foyer de condensation parenchymateuse alvéolaire étendu du lobe inférieur droit avec bronchogramme aérique, sans excavation ni abcès collecté. Épanchement pleural droit de faible abondance (18 mm). Absence d’embolie pulmonaire.',
          conclusion: 'Pneumopathie franche lobaire inférieure droite sans abcédation ni embolie pulmonaire.'
        }
      ]
    },
    {
      id: 'r2', serviceId: 'reanimation', bed: 'Box 2', name: 'BERNARD Lucas', age: 38, sex: 'H', stayDay: 'J2', status: 'critique',
      dx: 'Volet costal gauche + déglobulisation post-traumatique',
      alert: 'Hb 6,8 g/dL ↓↓', time: 'Il y a 1 h 05',
      updateNote: 'Transfusion de 2 CGR en cours + Acide tranexamique 1 g IVL.',
      labs: [
        { id: 'r2-l1', label: '14/12 10h00', source: 'Manuel', values: { hb: 9.6, plq: 175, na: 139, k: 4.1, creat: 88, crp: 42, tp: 76, ph: 7.34, pao2: 74, paco2: 45, lactates: 2.9 } },
        { id: 'r2-l2', label: '14/12 20h00', source: 'WhatsApp', values: { hb: 8.1, plq: 154, na: 140, k: 4.3, creat: 90, crp: 68, tp: 69, ph: 7.36, pao2: 78, paco2: 43, lactates: 2.4 } },
        { id: 'r2-l3', label: '15/12 07h45', source: 'WhatsApp', values: { hb: 6.8, plq: 138, na: 140, k: 4.4, creat: 91, crp: 84, tp: 65, ph: 7.37, pao2: 81, paco2: 42, lactates: 2.2 } }
      ],
      clinicalUpdates: [
        { id: 'r2-c1', time: '15/12 08h10', author: 'Dr MOUDENE Anas', note: 'Déglobulisation à 6,8 g/dL : transfusion de 2 CGR O négatif compatibilisés + contrôle Hb post-transfusionnel.', noteHtml: '', attachments: [] }
      ],
      imaging: [
        {
          id: 'r2-img1', modality: 'Radiographie', title: 'Radiographie thoracique de contrôle',
          date: '15/12 06h30', author: 'Dr Alami (Radiologie)', source: 'PACS / CR validé',
          indication: 'Contrôle après drainage pleural gauche et baisse de l’hémoglobine.',
          findings: 'Drain thoracique gauche en place en position apicale. Poumon gauche ré-expandu presque complètement, pas de pneumothorax résiduel.',
          conclusion: 'Bonne ré-expansion pulmonaire sous drain, pas de récidive d’hémothorax abondant.'
        }
      ]
    },
    { id: 'r3', serviceId: 'reanimation', bed: 'Box 3', name: 'TOURE Aminata', age: 51, sex: 'F', stayDay: 'J6', status: 'vigilance', dx: 'SDRA modéré', alert: 'CRP 128 mg/L ↑', time: 'Il y a 2 h 10', updateNote: 'Bonne tolérance de la ventilation spontanée, bilan hydrique négatif visé.' },
    { id: 'r4', serviceId: 'reanimation', bed: 'Box 4', name: 'GIRARD Henri', age: 74, sex: 'H', stayDay: 'J8', status: 'stable', dx: 'Sevrage respiratoire J4', alert: null, time: 'Il y a 3 h 30', updateNote: 'Extubé ce matin sans encombre, kinésithérapie respiratoire efficace.' },

    // Étage 1
    { id: 'e1-1', serviceId: 'etage1', bed: 'Chambre 12', name: 'ROUSSEAU Monique', age: 67, sex: 'F', stayDay: 'J2', status: 'stable', dx: 'Post-op J2 prothèse de hanche', alert: null, time: 'Aujourd’hui 09:15', updateNote: 'Premier lever au fauteuil réussi, cicatrice propre.' },
    { id: 'e1-2', serviceId: 'etage1', bed: 'Chambre 15', name: 'KHELIFI Youssef', age: 49, sex: 'H', stayDay: 'J3', status: 'vigilance', dx: 'Post-op colectomie droite', alert: 'CRP 128 mg/L ↑', time: 'Aujourd’hui 08:40', updateNote: 'Fébricule post-op J3, contrôle TDM demandé.' },

    // Étage 2
    { id: 'e2-1', serviceId: 'etage2', bed: 'Chambre 22', name: 'LAMBERT Suzanne', age: 79, sex: 'F', stayDay: 'J4', status: 'vigilance', dx: 'Décompensation cardiaque', alert: 'Créat 156 µmol/L ↑', time: 'Aujourd’hui 08:10', updateNote: 'Réponse diurétique satisfaisante sous Furosémide IV.' },
    { id: 'e2-2', serviceId: 'etage2', bed: 'Chambre 26', name: 'PETIT Antoine', age: 61, sex: 'H', stayDay: 'J1', status: 'stable', dx: 'Bilan pré-opératoire programmé', alert: null, time: 'Hier 18:20', updateNote: 'Consultation pré-anesthésique validée.' },

    // USI
    { id: 'usi1', serviceId: 'usi', bed: 'Box 1', name: 'MOREAU Claire', age: 71, sex: 'F', stayDay: 'J2', status: 'stable', dx: 'Post-op RVA biologique J2', alert: null, time: 'Aujourd’hui 10:05', updateNote: 'Drains taris, ablation envisagée cet après-midi.' },
    { id: 'usi2', serviceId: 'usi', bed: 'Box 2', name: 'DUPUIS Marc', age: 66, sex: 'H', stayDay: 'J3', status: 'vigilance', dx: 'Pancréatite aiguë stade E', alert: 'CRP 128 mg/L ↑', time: 'Aujourd’hui 07:50', updateNote: 'Hydratation adaptée, douleur contrôlée sous PCA Morphine.' },

    // Maternité
    {
      id: 'm1', serviceId: 'maternite', bed: 'Chambre 1', name: 'AMARI Salima', age: 31, sex: 'F', stayDay: 'J2', status: 'vigilance',
      dx: 'Pré-éclampsie modérée à 35 SA',
      alert: 'Plq 112 G/L ↓', time: 'Aujourd’hui 09:45',
      updateNote: 'Nicardipine orale poursuivie, bilan HELLP toutes les 12 h.',
      labs: [
        { id: 'm1-l1', label: '14/12 09h00', source: 'Manuel', values: { hb: 11.8, plq: 138, creat: 68, crp: 12, tp: 92, asat: 34, alat: 31, bili: 11 } },
        { id: 'm1-l2', label: '14/12 21h00', source: 'WhatsApp', values: { hb: 11.6, plq: 124, creat: 74, crp: 14, tp: 89, asat: 48, alat: 44, bili: 13 } },
        { id: 'm1-l3', label: '15/12 09h00', source: 'WhatsApp', values: { hb: 11.5, plq: 112, creat: 79, crp: 15, tp: 88, asat: 58, alat: 51, bili: 15 } }
      ],
      clinicalUpdates: [
        { id: 'm1-c1', time: '15/12 09h45', author: 'Dr MOUDENE Anas', note: 'Légère tendance à la baisse des plaquettes (112 G/L) et cytolyse modérée (ASAT 58 UI/L). Pas de céphalées ni barre épigastrique. Discussion obstétricale si Plq < 100 G/L.', noteHtml: '', attachments: [] }
      ],
      imaging: [
        {
          id: 'm1-img1', modality: 'Échographie / ETT', title: 'Échographie obstétricale & Doppler fœto-placentaire',
          date: '15/12 09h15', author: 'Dr Chraïbi (Gynéco-Obst.)', source: 'Compte rendu validé',
          indication: 'Surveillance du bien-être fœtal dans un contexte de pré-éclampsie à 35 SA.',
          findings: 'Grossesse monofœtale évolutive, présentation céphalique, activité cardiaque régulière à 142 bpm. Biométrie au 28e percentile. Doppler ombilical normal (IR 0,62).',
          conclusion: 'Bien-être fœtal conservé à 35 SA, absence de signe Doppler de souffrance fœtale chronique.'
        }
      ]
    },
    { id: 'm2', serviceId: 'maternite', bed: 'Chambre 2', name: 'FAURE Camille', age: 27, sex: 'F', stayDay: 'J1', status: 'stable', dx: 'Post-césarienne sous rachianesthésie J1', alert: null, time: 'Aujourd’hui 08:00', updateNote: 'Suites simples, reprise transit normale.' }
  ].map(ensureRichPatient);

  return {
    version: 1,
    patients,
    waConfig: {
      allowedChatIds: [],
      chats: []
    },
    waQueue: []
  };
}

class VenusDb {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.dbPath = path.join(dataDir, 'db.json');
    this.uploadsDir = path.join(dataDir, 'uploads');
    this.waAuthDir = path.join(dataDir, 'wa-auth');
    this.tessdataDir = path.join(dataDir, 'tessdata');

    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.mkdirSync(this.uploadsDir, { recursive: true });
    fs.mkdirSync(this.waAuthDir, { recursive: true });
    fs.mkdirSync(this.tessdataDir, { recursive: true });

    this.data = this._load();
  }

  _load() {
    if (fs.existsSync(this.dbPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(this.dbPath, 'utf8'));
        if (parsed && Array.isArray(parsed.patients)) {
          parsed.patients = parsed.patients.map(ensureRichPatient);
          parsed.waConfig = parsed.waConfig || { allowedChatIds: [], chats: [] };
          parsed.waQueue = Array.isArray(parsed.waQueue) ? parsed.waQueue : [];
          return parsed;
        }
      } catch (err) {
        console.error('[VENUS DB] Lecture impossible, réinitialisation démo:', err.message);
      }
    }
    const fresh = createDemoDb();
    this._save(fresh);
    return fresh;
  }

  _save(target = this.data) {
    const tmpPath = `${this.dbPath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(target, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.dbPath);
  }

  getServicesWithPatients() {
    return SERVICES_META.map((srv) => ({
      ...srv,
      patients: this.data.patients.filter((p) => p.serviceId === srv.id)
    }));
  }

  getPatients() {
    return this.data.patients;
  }

  getPatientById(id) {
    return this.data.patients.find((p) => p.id === id) || null;
  }

  createPatient(payload) {
    const lastName = String(payload.lastName || '').trim().toUpperCase();
    const firstName = String(payload.firstName || '').trim();
    const fullName = payload.name ? String(payload.name).trim() : `${lastName} ${firstName}`.trim();
    if (!fullName) throw new Error('Nom du malade requis.');

    const srv = SERVICES_META.find((s) => s.id === payload.serviceId) || SERVICES_META[0];
    const bed = payload.bed && srv.rooms.includes(payload.bed) ? payload.bed : srv.rooms[0];

    const patient = ensureRichPatient({
      id: 'pat-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      serviceId: srv.id,
      bed,
      name: fullName,
      age: Number(payload.age) || 45,
      sex: payload.sex === 'F' ? 'F' : 'H',
      stayDay: 'J1',
      status: ['critique', 'vigilance', 'stable'].includes(payload.status) ? payload.status : 'stable',
      dx: String(payload.dx || 'Admission récente').trim(),
      alert: null,
      time: 'À l’instant',
      updateNote: payload.updateNote ? String(payload.updateNote).trim() : 'Dossier créé dans VENUS.',
      labs: Array.isArray(payload.labs) ? payload.labs : [],
      clinicalUpdates: [
        {
          id: 'cu-' + Date.now(),
          time: nowLabel(),
          author: 'Dr MOUDENE Anas',
          note: payload.updateNote ? String(payload.updateNote).trim() : `Admission en ${srv.name} · ${bed}.`,
          noteHtml: '',
          attachments: []
        }
      ],
      imaging: []
    });

    this.data.patients.unshift(patient);
    this._save();
    return patient;
  }

  updatePatient(id, patch) {
    const p = this.getPatientById(id);
    if (!p) throw new Error('Malade introuvable.');
    if (patch.status && ['critique', 'vigilance', 'stable'].includes(patch.status)) p.status = patch.status;
    if (typeof patch.dx === 'string' && patch.dx.trim()) p.dx = patch.dx.trim();
    if (typeof patch.bed === 'string' && patch.bed.trim()) p.bed = patch.bed.trim();
    if (typeof patch.stayDay === 'string' && patch.stayDay.trim()) p.stayDay = patch.stayDay.trim();
    this._save();
    return p;
  }

  transferPatient(id, serviceId, bed) {
    const p = this.getPatientById(id);
    if (!p) throw new Error('Malade introuvable.');
    const srv = SERVICES_META.find((s) => s.id === serviceId);
    if (!srv) throw new Error('Service introuvable.');
    p.serviceId = srv.id;
    p.bed = bed && srv.rooms.includes(bed) ? bed : srv.rooms[0];
    p.time = 'À l’instant';
    p.updateNote = `Transfert effectué vers ${srv.name} · ${p.bed}.`;
    p.clinicalUpdates.unshift({
      id: 'cu-tr-' + Date.now(),
      time: nowLabel(),
      author: 'Dr MOUDENE Anas',
      note: p.updateNote,
      noteHtml: '',
      attachments: []
    });
    this._save();
    return p;
  }

  deletePatient(id) {
    const before = this.data.patients.length;
    this.data.patients = this.data.patients.filter((p) => p.id !== id);
    if (this.data.patients.length === before) throw new Error('Malade introuvable.');
    this._save();
  }

  addClinicalNote(patientId, { note, noteHtml, attachments }) {
    const p = this.getPatientById(patientId);
    if (!p) throw new Error('Malade introuvable.');
    const cleanNote = String(note || '').trim();
    const cleanHtml = sanitizeHtml(noteHtml || '');
    const safeAtts = Array.isArray(attachments) ? attachments : [];
    if (!cleanNote && safeAtts.length === 0) {
      throw new Error('Veuillez saisir une note ou joindre un document.');
    }

    const entry = {
      id: 'cu-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
      time: nowLabel(),
      author: 'Dr MOUDENE Anas',
      note: cleanNote || 'Document(s) clinique(s) joint(s).',
      noteHtml: cleanHtml,
      attachments: safeAtts
    };

    p.clinicalUpdates.unshift(entry);
    p.time = 'À l’instant';
    p.updateNote = cleanNote || `${safeAtts.length} document(s) joint(s)`;
    this._save();
    return entry;
  }

  addLabPanel(patientId, { label, source, values }) {
    const p = this.getPatientById(patientId);
    if (!p) throw new Error('Malade introuvable.');
    if (!values || Object.keys(values).length === 0) {
      throw new Error('Au moins une valeur biologique est requise.');
    }

    const panel = {
      id: 'lab-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
      label: String(label || nowLabel()).trim(),
      source: source || 'Manuel',
      values
    };

    p.labs.push(panel);
    const alerts = buildActiveLabAlerts(p);
    p.alert = alerts.length > 0 ? alerts[0].label : null;
    if (alerts.some((a) => a.critical)) p.status = 'critique';
    else if (alerts.length > 0 && p.status === 'stable') p.status = 'vigilance';
    p.time = 'À l’instant';
    p.updateNote = `Bilan biologique (${panel.source}) ajouté : ${Object.keys(values).length} paramètres.`;
    this._save();
    return panel;
  }

  addImagingReport(patientId, payload) {
    const p = this.getPatientById(patientId);
    if (!p) throw new Error('Malade introuvable.');
    const title = String(payload.title || '').trim();
    const conclusion = String(payload.conclusion || '').trim();
    if (!title || !conclusion) throw new Error('Intitulé et conclusion requis.');

    const report = {
      id: 'img-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
      modality: payload.modality || 'TDM / Scanner',
      title,
      date: String(payload.date || nowLabel()).trim(),
      author: String(payload.author || 'Dr MOUDENE Anas').trim(),
      source: payload.source || 'Saisie manuelle',
      indication: String(payload.indication || 'Surveillance clinique').trim(),
      findings: String(payload.findings || conclusion).trim(),
      conclusion
    };

    p.imaging.unshift(report);
    this._save();
    return report;
  }

  getWaConfig() {
    return this.data.waConfig;
  }

  setWaChats(chats) {
    const existing = new Map((this.data.waConfig.chats || []).map((c) => [c.id, c]));
    for (const c of chats) {
      const prev = existing.get(c.id);
      existing.set(c.id, {
        id: c.id,
        name: c.name || prev?.name || c.id,
        type: c.type || prev?.type || 'groupe',
        subtitle: c.subtitle || prev?.subtitle || '',
        lastMessageAt: c.lastMessageAt || prev?.lastMessageAt || 'Récemment'
      });
    }
    this.data.waConfig.chats = Array.from(existing.values());
    this._save();
    return this.data.waConfig;
  }

  setWaAllowedChats(allowedIds) {
    this.data.waConfig.allowedChatIds = Array.from(new Set(allowedIds || []));
    this._save();
    return this.data.waConfig;
  }

  getWaQueue() {
    return this.data.waQueue;
  }

  enqueueWaItem(item) {
    this.data.waQueue.unshift(item);
    this._save();
    return item;
  }

  updateWaItem(id, patch) {
    const item = this.data.waQueue.find((q) => q.id === id);
    if (!item) throw new Error('Élément de file introuvable.');
    Object.assign(item, patch);
    this._save();
    return item;
  }

  validateWaItem(id, overrides = {}) {
    const idx = this.data.waQueue.findIndex((q) => q.id === id);
    if (idx === -1) throw new Error('Élément introuvable dans la file.');
    const item = { ...this.data.waQueue[idx], ...overrides };

    const valuesObj = {};
    for (const v of item.values || []) {
      const num = Number(String(v.value || '').replace(',', '.'));
      if (!Number.isNaN(num) && v.code) valuesObj[v.code] = num;
    }

    let targetPatient;
    if (item.createNewMode) {
      targetPatient = this.createPatient({
        lastName: item.newLastName,
        firstName: item.newFirstName,
        sex: item.newSex,
        age: item.newAge,
        serviceId: item.newServiceId,
        bed: item.newBed,
        dx: item.newDx || 'Admission via bilan WhatsApp',
        updateNote: `Dossier créé et bilan (${item.fileType}) validé depuis WhatsApp.`
      });
    } else {
      targetPatient = this.getPatientById(item.matchedPatientId);
      if (!targetPatient) throw new Error('Sélectionnez un malade existant ou créez un nouveau malade.');
    }

    this.addLabPanel(targetPatient.id, {
      label: item.sampledLabel || nowLabel(),
      source: 'WhatsApp',
      values: valuesObj
    });

    this.data.waQueue.splice(idx, 1);
    this._save();
    return { patient: targetPatient };
  }

  rejectWaItem(id) {
    const before = this.data.waQueue.length;
    this.data.waQueue = this.data.waQueue.filter((q) => q.id !== id);
    if (this.data.waQueue.length === before) throw new Error('Élément introuvable.');
    this._save();
  }

  resetDemo() {
    this.data = createDemoDb();
    this._save();
    return this.data;
  }
}

module.exports = { VenusDb, sanitizeHtml, nowLabel };
