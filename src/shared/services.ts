export interface ServiceTemplate {
  id: string;
  name: string;
  subtitle: string;
  showSubtitle: boolean;
  rooms: string[];
}

export const SERVICE_TEMPLATES: readonly ServiceTemplate[] = [
  {
    id: 'urgences',
    name: 'Urgences',
    subtitle: '4 Salles',
    showSubtitle: true,
    rooms: ['Salle 1', 'Salle 2', 'Salle 3', 'Salle 4']
  },
  {
    id: 'reanimation',
    name: 'Réanimation',
    subtitle: '5 Box',
    showSubtitle: true,
    rooms: ['Box 1', 'Box 2', 'Box 3', 'Box 4', 'Box 5']
  },
  {
    id: 'etage1',
    name: 'Étage 1',
    subtitle: 'Chambres 11 à 18',
    showSubtitle: true,
    rooms: ['Chambre 11', 'Chambre 12', 'Chambre 13', 'Chambre 14', 'Chambre 15', 'Chambre 16', 'Chambre 17', 'Chambre 18']
  },
  {
    id: 'etage2',
    name: 'Étage 2',
    subtitle: 'Chambres 21 à 28',
    showSubtitle: true,
    rooms: ['Chambre 21', 'Chambre 22', 'Chambre 23', 'Chambre 24', 'Chambre 25', 'Chambre 26', 'Chambre 27', 'Chambre 28']
  },
  {
    id: 'usi',
    name: 'USI',
    subtitle: 'Unité de soins intensifs',
    showSubtitle: false,
    rooms: ['Box 1', 'Box 2', 'Box 3', 'Box 4']
  },
  {
    id: 'maternite',
    name: 'Maternité',
    subtitle: 'Hospitalisation',
    showSubtitle: false,
    rooms: ['Chambre 1', 'Chambre 2', 'Chambre 3', 'Chambre 4']
  }
];
