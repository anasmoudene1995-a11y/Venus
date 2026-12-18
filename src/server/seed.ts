import { SERVICE_TEMPLATES } from '../shared/services.js';
import type {
  ArchivedPatient,
  AuthSession,
  CustomAlert,
  PatientRecord,
  ServiceDef,
  StaffAiConfig,
  StaffChatMessage,
  UserAccount,
  WhatsAppDiscussion,
  WhatsAppQueueItem,
  WhatsAppStep
} from '../shared/types.js';
import { hashPassword } from './crypto.js';

export interface VenusDatabase {
  users: UserAccount[];
  rememberedUserId: string | null;
  sessions: AuthSession[];
  services: ServiceDef[];
  archivedPatients: ArchivedPatient[];
  customAlerts: CustomAlert[];
  dismissedAlerts: string[];
  whatsapp: {
    connected: boolean;
    waStep: WhatsAppStep;
    discussions: WhatsAppDiscussion[];
    queue: WhatsAppQueueItem[];
  };
  staffAiByUser: Record<string, StaffAiConfig>;
  staffPromptsByUser: Record<string, string>;
  staffChatsByUser: Record<string, Record<string, StaffChatMessage[]>>;
}

const ECG_SAMPLE_SVG =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 150">` +
  `<rect width="520" height="150" fill="#FFF7F5"/>` +
  `<g stroke="#F5C6C0" stroke-width="0.6">` +
  Array.from({ length: 26 }, (_, i) => `<line x1="${i * 20}" y1="0" x2="${i * 20}" y2="150"/>`).join('') +
  Array.from({ length: 8 }, (_, i) => `<line x1="0" y1="${i * 20}" x2="520" y2="${i * 20}"/>`).join('') +
  `</g>` +
  `<text x="12" y="20" font-family="Segoe UI, sans-serif" font-size="11" font-weight="700" fill="#7F1D1D">ECG 12 dérivations (V2–V4) · Ondes T amples pointues (K+ 6,3 mmol/L)</text>` +
  `<polyline fill="none" stroke="#1C1A17" stroke-width="2" stroke-linejoin="round" points="10,95 45,95 55,89 65,95 82,95 86,105 93,34 100,118 106,95 118,95 130,52 142,95 190,95 200,89 210,95 227,95 231,105 238,32 245,118 251,95 263,95 275,50 287,95 335,95 345,89 355,95 372,95 376,105 383,34 390,118 396,95 408,95 420,52 432,95 510,95"/>` +
  `</svg>`;

const ECG_SAMPLE_DATA_URL = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(ECG_SAMPLE_SVG);

type PartialSeedPatient = Partial<PatientRecord> & Pick<PatientRecord, 'id' | 'bed' | 'name' | 'age' | 'sex' | 'status' | 'dx'>;

function buildDefaultPatientLabs(id: string, isVigil: boolean) {
  return [
    { id: `${id}-l1`, label: '13/12 08h00', source: 'Manuel' as const, values: { hb: 12.6, gb: isVigil ? 13.4 : 8.2, plq: 235, na: 139, k: 4.1, uree: 6.2, creat: isVigil ? 132 : 84, crp: isVigil ? 96 : 18, tp: 88, tca: 1.05, fib: 3.4, asat: 26, alat: 24, bili: 11, tropo: 10 } },
    { id: `${id}-l2`, label: '15/12 08h00', source: 'WhatsApp' as const, values: { hb: 12.3, gb: isVigil ? 12.1 : 7.4, plq: 248, na: 140, k: 4.1, uree: 6.8, creat: isVigil ? 156 : 80, crp: isVigil ? 128 : 11, tp: 91, tca: 1.02, fib: 3.1, asat: 24, alat: 21, bili: 10, tropo: 9 } }
  ];
}

function buildDefaultPatientImaging(id: string, dx: string) {
  return [
    {
      id: `${id}-img1`,
      modality: 'Radiographie' as const,
      title: 'Radiographie thoracique de référence',
      date: '14/12 10h00',
      author: 'Dr Alami (Radiologie)',
      source: 'PACS / CR validé',
      indication: `Bilan d’imagerie initial — ${dx}`,
      findings: 'Silhouette cardio-médiastinale de taille normale. Parenchyme pulmonaire clair, culs-de-sac pleuraux libres.',
      conclusion: 'Examen thoracique sans anomalie pleuro-parenchymateuse aiguë évolutive.'
    }
  ];
}

function ensurePatientDefaults(p: PartialSeedPatient): PatientRecord {
  const time = p.time ?? 'Aujourd’hui 09:00';
  const updateNote = p.updateNote ?? 'État clinique stable, poursuite de la surveillance.';
  return {
    id: p.id,
    bed: p.bed,
    name: p.name,
    age: p.age,
    sex: p.sex,
    stayDay: p.stayDay ?? 'J2',
    status: p.status,
    dx: p.dx,
    alert: p.alert ?? null,
    time,
    updateNote,
    labs: p.labs ?? buildDefaultPatientLabs(p.id, p.status === 'vigilance'),
    clinicalUpdates: p.clinicalUpdates ?? [{ id: `${p.id}-c1`, time, author: 'Dr MOUDENE Anas', note: updateNote, attachments: [] }],
    imaging: p.imaging ?? buildDefaultPatientImaging(p.id, p.dx)
  };
}

function buildUrgencesPatients(): PatientRecord[] {
  return [
    ensurePatientDefaults({
      id: 'u1', bed: 'Salle 1', name: 'HADJALI Sofiane', age: 42, sex: 'H', stayDay: 'H4', status: 'critique',
      dx: 'Polytraumatisme thoraco-abdominal', alert: 'Lactates 4,6 mmol/L ↑↑', time: 'Il y a 18 min',
      updateNote: 'Remplissage cristalloïdes 1000 mL en cours, TDM corps entier programmé.',
      labs: [
        { id: 'u1-l1', label: '15/12 06h30', source: 'Manuel', values: { hb: 9.8, gb: 14.2, plq: 164, na: 138, k: 4.5, uree: 6.1, creat: 112, tp: 62, tca: 1.28, fib: 1.8, ph: 7.28, paco2: 46, pao2: 72, lactates: 5.1 } },
        { id: 'u1-l2', label: '15/12 08h30', source: 'WhatsApp', values: { hb: 9.1, gb: 13.8, plq: 148, na: 139, k: 4.6, uree: 6.3, creat: 116, tp: 59, tca: 1.31, fib: 1.7, ph: 7.31, paco2: 43, pao2: 81, lactates: 4.8 } },
        { id: 'u1-l3', label: '15/12 10h15', source: 'WhatsApp', values: { hb: 8.9, gb: 13.5, plq: 142, na: 139, k: 4.7, uree: 6.4, creat: 118, tp: 58, tca: 1.32, fib: 1.6, ph: 7.33, paco2: 41, pao2: 86, lactates: 4.6 } }
      ],
      clinicalUpdates: [
        { id: 'u1-c1', time: '15/12 10h20', author: 'Dr MOUDENE Anas', note: 'Remplissage cristalloïdes 1000 mL + Acide tranexamique 1 g IVL, TDM corps entier programmé.', attachments: [] },
        { id: 'u1-c2', time: '15/12 08h40', author: 'Dr IDRISSI Karim', note: 'Persistance d’une hyperlactatémie à 4,8 mmol/L et légère baisse de l’Hb. Groupe-RAI prélevé en urgence.', attachments: [] }
      ],
      imaging: [
        {
          id: 'u1-img1', modality: 'TDM / Scanner', title: 'Body-TDM (TDM corps entier injecté)',
          date: '15/12 09h45', author: 'Dr Berrada (Radiologie)', source: 'PACS / CR validé',
          indication: 'Bilan lésionnel initial d’un polytraumatisme à haute cinétique.',
          findings: 'Étage thoracique : contusion parenchymateuse basale gauche modérée sans pneumothorax.\nÉtage abdominal : lacération splénique grade II sans fuite active de produit de contraste.',
          conclusion: 'Contusion pulmonaire basale gauche + lacération splénique grade II sans saignement actif.'
        }
      ]
    }),
    ensurePatientDefaults({ id: 'u2', bed: 'Salle 2', name: 'LEFEBVRE Nadia', age: 58, sex: 'F', stayDay: 'H6', status: 'vigilance', dx: 'Douleur thoracique atypique', alert: 'Tropo 48 ng/L ↑', time: 'Il y a 42 min', updateNote: 'ECG sans sus-décalage ST, 2e dosage troponine à H3.' }),
    ensurePatientDefaults({ id: 'u3', bed: 'Salle 3', name: 'MERCIER Paul', age: 29, sex: 'H', stayDay: 'H3', status: 'stable', dx: 'Colique néphrétique fébrile', alert: null, time: 'Il y a 1 h 15', updateNote: 'Antalgie IV + antibiothérapie probabiliste débutée après ECBU.' })
  ];
}

function buildReanimationPatients(): PatientRecord[] {
  return [
    ensurePatientDefaults({
      id: 'r1', bed: 'Box 1', name: 'BENALI Karim', age: 64, sex: 'H', stayDay: 'J4', status: 'critique',
      dx: 'Choc septique à point de départ pulmonaire', alert: 'K+ 6,3 mmol/L ↑↑', time: 'Il y a 12 min',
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
          attachments: [{ id: 'att-ecg-1', name: 'ECG_Benali_1512_08h25.png', kind: 'ECG', mime: 'image/svg+xml', dataUrl: ECG_SAMPLE_DATA_URL }]
        },
        { id: 'r1-c2', time: '14/12 18h10', author: 'Dr MOUDENE Anas', note: 'Amélioration de l’hématose et décroissance franche de la CRP (128 mg/L) et des lactates (1,8). Descente FiO2 de 60% à 45%, PEP maintenue à 8.', attachments: [] },
        { id: 'r1-c3', time: '13/12 14h20', author: 'Dr IDRISSI Karim', note: 'Majoration de la créatinine à 192 µmol/L avec oligurie relative. Relance diurétique prudente au Furosémide après vérification volémie par ETT.', attachments: [] },
        { id: 'r1-c4', time: '12/12 09h00', author: 'Dr MOUDENE Anas', note: 'Antibiothérapie probabiliste par Pipéracilline-Tazobactam + Amikacine débutée après hémocultures et LBA. Noradrénaline à 0,25 µg/kg/min.', attachments: [] }
      ],
      imaging: [
        {
          id: 'r1-img1', modality: 'Radiographie', title: 'Radiographie thoracique au lit (face AP)',
          date: '15/12 07h00', author: 'Dr Alami (Radiologie)', source: 'PACS / CR validé',
          indication: 'Réévaluation du foyer pulmonaire basal droit et contrôle des dispositifs invasifs à J4.',
          findings: 'Sonde d’intubation trachéale en place, extrémité distale à 3,5 cm de la carène. Voie veineuse centrale jugulaire interne droite en projection atrio-cavale supérieure.\nRégression partielle de l’opacité alvéolaire systématisée du lobe inférieur droit comparativement au cliché du 13/12.',
          conclusion: 'Régression radiologique partielle de la pneumopathie basale droite. Dispositifs en bonne position, pas de pneumothorax.'
        },
        {
          id: 'r1-img2', modality: 'Échographie / ETT', title: 'Échocardiographie transthoracique (ETT)',
          date: '13/12 13h45', author: 'Dr MOUDENE Anas', source: 'Au lit du malade',
          indication: 'Évaluation hémodynamique devant majoration de la créatinine et oligurie relative.',
          findings: 'Ventricule gauche non dilaté, FEVG estimée à 55-60 %. Profil mitral E/A < 1, E/e’ = 7. TAPSE à 21 mm. VCI à 13 mm avec variabilité respiratoire > 18 %.',
          conclusion: 'Fonction systolique VG conservée sans surcharge droite. Précharge-dépendance probable.'
        },
        {
          id: 'r1-img3', modality: 'TDM / Scanner', title: 'TDM thoracique injecté',
          date: '12/12 10h30', author: 'Dr Berrada (Radiologie)', source: 'PACS / CR validé',
          indication: 'Choc septique d’origine respiratoire, recherche d’abcédation ou d’embolie pulmonaire.',
          findings: 'Foyer de condensation alvéolaire du lobe inférieur droit avec bronchogramme aérique, sans excavation ni abcès. Absence d’embolie pulmonaire.',
          conclusion: 'Pneumopathie franche lobaire inférieure droite sans abcédation ni embolie pulmonaire.'
        }
      ]
    }),
    ensurePatientDefaults({
      id: 'r2', bed: 'Box 2', name: 'BERNARD Lucas', age: 38, sex: 'H', stayDay: 'J2', status: 'critique',
      dx: 'Volet costal gauche + déglobulisation post-traumatique', alert: 'Hb 6,8 g/dL ↓↓', time: 'Il y a 1 h 05',
      updateNote: 'Transfusion de 2 CGR en cours + Acide tranexamique 1 g IVL.',
      labs: [
        { id: 'r2-l1', label: '14/12 10h00', source: 'Manuel', values: { hb: 9.6, plq: 175, na: 139, k: 4.1, creat: 88, crp: 42, tp: 76, ph: 7.34, pao2: 74, paco2: 45, lactates: 2.9 } },
        { id: 'r2-l2', label: '14/12 20h00', source: 'WhatsApp', values: { hb: 8.1, plq: 154, na: 140, k: 4.3, creat: 90, crp: 68, tp: 69, ph: 7.36, pao2: 78, paco2: 43, lactates: 2.4 } },
        { id: 'r2-l3', label: '15/12 07h45', source: 'WhatsApp', values: { hb: 6.8, plq: 138, na: 140, k: 4.4, creat: 91, crp: 84, tp: 65, ph: 7.37, pao2: 81, paco2: 42, lactates: 2.2 } }
      ],
      clinicalUpdates: [
        { id: 'r2-c1', time: '15/12 08h10', author: 'Dr MOUDENE Anas', note: 'Déglobulisation à 6,8 g/dL : transfusion de 2 CGR O négatif compatibilisés + contrôle Hb post-transfusionnel.', attachments: [] }
      ]
    }),
    ensurePatientDefaults({ id: 'r3', bed: 'Box 3', name: 'TOURE Aminata', age: 51, sex: 'F', stayDay: 'J6', status: 'vigilance', dx: 'SDRA modéré', alert: 'CRP 128 mg/L ↑', time: 'Il y a 2 h 10', updateNote: 'Bonne tolérance de la ventilation spontanée, bilan hydrique négatif visé.' }),
    ensurePatientDefaults({ id: 'r4', bed: 'Box 4', name: 'GIRARD Henri', age: 74, sex: 'H', stayDay: 'J8', status: 'stable', dx: 'Sevrage respiratoire J4', alert: null, time: 'Il y a 3 h 30', updateNote: 'Extubé ce matin sans encombre, kinésithérapie respiratoire efficace.' })
  ];
}

function buildSeedPatientsByService(): Record<string, PatientRecord[]> {
  return {
    urgences: buildUrgencesPatients(),
    reanimation: buildReanimationPatients(),
    etage1: [
      ensurePatientDefaults({ id: 'e1-1', bed: 'Chambre 12', name: 'ROUSSEAU Monique', age: 67, sex: 'F', stayDay: 'J2', status: 'stable', dx: 'Post-op prothèse de hanche', alert: null, time: 'Aujourd’hui 08:30', updateNote: 'Lever précoce validé, Hb post-op stable à 11,4 g/dL.' }),
      ensurePatientDefaults({ id: 'e1-2', bed: 'Chambre 15', name: 'KADRI Youssef', age: 55, sex: 'H', stayDay: 'J3', status: 'vigilance', dx: 'Post-op colectomie gauche', alert: 'CRP 84 mg/L ↑', time: 'Aujourd’hui 09:15', updateNote: 'Reprise progressive du transit, surveillance température et cicatrice.' })
    ],
    etage2: [
      ensurePatientDefaults({ id: 'e2-1', bed: 'Chambre 21', name: 'LAURENT Pierre', age: 71, sex: 'H', stayDay: 'J4', status: 'stable', dx: 'Pneumopathie communautaire', alert: null, time: 'Aujourd’hui 07:50', updateNote: 'Apyrétique depuis 48 h, relais antibiothérapie per os.' }),
      ensurePatientDefaults({ id: 'e2-2', bed: 'Chambre 26', name: 'MANSOURI Salima', age: 49, sex: 'F', stayDay: 'J1', status: 'stable', dx: 'Post-op cholécystectomie cœlioscopique', alert: null, time: 'Aujourd’hui 10:05', updateNote: 'Suites opératoires simples, alimentation reprise.' })
    ],
    usi: [
      ensurePatientDefaults({ id: 'usi1', bed: 'Box 1', name: 'MOREAU Claire', age: 71, sex: 'F', stayDay: 'J3', status: 'vigilance', dx: 'Décompensation cardiaque globale', alert: 'NT-proBNP 2450 pg/mL ↑', time: 'Aujourd’hui 08:45', updateNote: 'Déplétion par Furosémide IVSE poursuivie, contrôle iono-créatinine cet après-midi.' }),
      ensurePatientDefaults({ id: 'usi2', bed: 'Box 2', name: 'ALAMI Rachid', age: 62, sex: 'H', stayDay: 'J2', status: 'stable', dx: 'Post-angioplastie SCA ST+', alert: null, time: 'Aujourd’hui 09:40', updateNote: 'Double antiagrégation plaquettaire tolérée, troponine en décroissance.' })
    ],
    maternite: [
      ensurePatientDefaults({ id: 'm1', bed: 'Chambre 1', name: 'BERRADA Kenza', age: 31, sex: 'F', stayDay: 'J1', status: 'vigilance', dx: 'Post-partum immédiat — Pré-éclampsie modérée', alert: 'Plq 112 G/L ↓', time: 'Aujourd’hui 09:20', updateNote: 'PA contrôlée sous Nicardipine per os, surveillance bilan hépatique et plaquettes à H12.' }),
      ensurePatientDefaults({ id: 'm2', bed: 'Chambre 2', name: 'FAURE Camille', age: 27, sex: 'F', stayDay: 'J1', status: 'stable', dx: 'Post-césarienne sous rachianesthésie', alert: null, time: 'Aujourd’hui 08:00', updateNote: 'Suites simples, reprise transit normale.' })
    ]
  };
}

function buildDefaultDiscussions(): WhatsAppDiscussion[] {
  return [
    { id: 'chat-venus', name: 'VENUS — Discussion dédiée', type: 'Discussion dédiée · Bilans, Imageries & ECG', subtitle: 'Transférez bilans, scanners et photos ici (recommandé)', checked: true },
    { id: 'chat-rea', name: 'Garde Réanimation & Bilans', type: 'Groupe · 14 membres', subtitle: 'Dernier message : Interne Garde Réa (08:22)', checked: false },
    { id: 'chat-urg', name: 'Urgences — Déchocage & GDS', type: 'Groupe · 19 membres', subtitle: 'Dernier message : Dr Idrissi Urgences (10:04)', checked: false },
    { id: 'chat-labo', name: 'Labo Central — Résultats Urgents', type: 'Discussion · Contact vérifié', subtitle: 'Dernier message : Biologiste de garde (Hier 22:18)', checked: false },
    { id: 'chat-mat', name: 'Garde Maternité / Obstétrique', type: 'Groupe · 11 membres', subtitle: 'Dernier message : Dr Chraïbi (09:10)', checked: false },
    { id: 'chat-fam', name: 'Famille & Amis', type: 'Groupe · Personnel', subtitle: 'Ignoré automatiquement si non coché', checked: false }
  ];
}

function buildDefaultQueue(): WhatsAppQueueItem[] {
  return [
    {
      id: 'wa-1',
      fileType: 'PDF',
      filename: 'Bilan_Benali_1712_16h15.pdf',
      sender: 'Interne Garde Réa (+212 6 12 •• •• 44)',
      caption: 'Contrôle fin d’après-midi Box 1 Benali',
      receivedAt: 'Aujourd’hui 16:20',
      sampledLabel: '17/12 16h15',
      detectedName: 'BENALI Karim',
      matchedServiceId: 'reanimation',
      matchedPatientId: 'r1',
      createNewMode: false,
      newLastName: 'BENALI',
      newFirstName: 'Karim',
      newSex: 'H',
      newAge: '64',
      newServiceId: 'reanimation',
      newBed: 'Box 1',
      newDx: '',
      rawExcerpt: 'LABORATOIRE CENTRAL - CH\nPatient : M. BENALI Karim (Box 1)\nPrelevement : 17/12/2026 16:15\nHemoglobine : 10,8 g/dL\nLeucocytes : 10,4 G/L\nPlaquettes : 196 G/L\nNatremie : 140 mmol/L\nKaliemie : 5,1 mmol/L\nCreatinine : 186 umol/L\nCRP : 48 mg/L\nLactates : 1,1 mmol/L',
      values: [
        { code: 'hb', name: 'Hémoglobine', value: '10.8', unit: 'g/dL', flag: 'low', converted: false },
        { code: 'gb', name: 'Leucocytes (GB)', value: '10.4', unit: 'G/L', flag: 'high', converted: false },
        { code: 'plq', name: 'Plaquettes', value: '196', unit: 'G/L', flag: 'normal', converted: false },
        { code: 'na', name: 'Natrémie (Na+)', value: '140', unit: 'mmol/L', flag: 'normal', converted: false },
        { code: 'k', name: 'Kaliémie (K+)', value: '5.1', unit: 'mmol/L', flag: 'high', converted: false },
        { code: 'creat', name: 'Créatininémie', value: '186', unit: 'µmol/L', flag: 'high', converted: false },
        { code: 'crp', name: 'CRP', value: '48', unit: 'mg/L', flag: 'high', converted: false },
        { code: 'lactates', name: 'Lactates artériels', value: '1.1', unit: 'mmol/L', flag: 'normal', converted: false }
      ]
    },
    {
      id: 'wa-2',
      fileType: 'Image',
      filename: 'Photo_GDS_ElAmrani.jpg',
      sender: 'Dr Idrissi Urgences (+212 6 55 •• •• 19)',
      caption: 'GDS entrée Salle 4 Mme El Amrani Salma',
      receivedAt: 'Aujourd’hui 16:04',
      sampledLabel: '17/12 16h00',
      detectedName: 'EL AMRANI Salma',
      matchedServiceId: null,
      matchedPatientId: '',
      createNewMode: true,
      newLastName: 'EL AMRANI',
      newFirstName: 'Salma',
      newSex: 'F',
      newAge: '47',
      newServiceId: 'urgences',
      newBed: 'Salle 4',
      newDx: 'Détresse respiratoire aiguë',
      rawExcerpt: 'GAZ DU SANG ARTERIEL (Photo OCR)\nPatient : Mme EL AMRANI Salma\nDate : 17/12/2026 16:00\nHb : 92 g/L (converti -> 9,2 g/dL)\npH : 7,26\nPaCO2 : 52 mmHg\nPaO2 : 62 mmHg\nLactates : 4,4 mmol/L',
      values: [
        { code: 'hb', name: 'Hémoglobine', value: '9.2', unit: 'g/dL', flag: 'low', converted: true },
        { code: 'ph', name: 'pH artériel', value: '7.26', unit: '', flag: 'critical_low', converted: false },
        { code: 'pao2', name: 'PaO2', value: '62', unit: 'mmHg', flag: 'low', converted: false },
        { code: 'paco2', name: 'PaCO2', value: '52', unit: 'mmHg', flag: 'high', converted: false },
        { code: 'lactates', name: 'Lactates artériels', value: '4.4', unit: 'mmol/L', flag: 'critical_high', converted: false }
      ]
    }
  ];
}

export function createInitialDatabase(defaultPrompt: string): VenusDatabase {
  const defaultPwdHash = hashPassword('venus2026');
  const users: UserAccount[] = [
    { id: 'doc-anas', name: 'Dr MOUDENE Anas', shortGreeting: 'Dr ANAS', role: 'Anesthésiste-Réanimateur', username: 'Dr MOUDENE Anas', passwordHash: defaultPwdHash },
    { id: 'doc-idrissi', name: 'Dr IDRISSI Karim', shortGreeting: 'Dr IDRISSI', role: 'Médecin Urgentiste', username: 'dr.idrissi', passwordHash: defaultPwdHash },
    { id: 'doc-benjelloun', name: 'Dr BENJELLOUN Salma', shortGreeting: 'Dr BENJELLOUN', role: 'Anesthésiste-Réanimateur', username: 'dr.benjelloun', passwordHash: defaultPwdHash },
    { id: 'doc-chraibi', name: 'Dr CHRAÏBI Youssef', shortGreeting: 'Dr CHRAÏBI', role: 'Interne de garde', username: 'dr.chraibi', passwordHash: defaultPwdHash }
  ];

  const patientsMap = buildSeedPatientsByService();
  const services: ServiceDef[] = SERVICE_TEMPLATES.map((tpl) => ({
    ...tpl,
    rooms: [...tpl.rooms],
    patients: patientsMap[tpl.id] ?? []
  }));

  return {
    users,
    rememberedUserId: 'doc-anas',
    sessions: [],
    services,
    archivedPatients: [],
    customAlerts: [],
    dismissedAlerts: [],
    whatsapp: {
      connected: false,
      waStep: 'qr',
      discussions: buildDefaultDiscussions(),
      queue: buildDefaultQueue()
    },
    staffAiByUser: {},
    staffPromptsByUser: { 'doc-anas': defaultPrompt },
    staffChatsByUser: {}
  };
}
