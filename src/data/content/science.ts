import type { ContentItem } from '../../types/content';

export const scienceContent: ContentItem[] = [
  {
    id: 'sci-solar-system',
    title: 'Solar System Model',
    description: 'Interactive 3D model of the solar system.',
    type: 'tool',
    category: 'science',
    subjects: ['Astronomy'],
    gradeLevels: ['3rd', '4th', '5th'],
    externalUrl: 'https://eyes.nasa.gov/apps/solar-system',
    thumbnail: '/assets/thumbnails/solar-system.jpg',
    isFeatured: true,
    dateAdded: '2023-09-20'
  },
  {
    id: 'sci-introduction-to-graphs',
    title: 'Introduction to Graphs',
    description: 'Learn how to read, create, and interpret graphs and charts.',
    type: 'tool',
    category: 'science',
    subjects: ['Data Analysis', 'Mathematics'],
    gradeLevels: ['All'],
    customHtmlPath: '/FinalGraph/index.html',
    thumbnail: '/assets/thumbnails/optimized/final-graph-128.webp',
    dateAdded: '2026-01-24'
  },
  {
    id: 'animal-champion',
    title: 'Animal Champion',
    description: 'Identify 95 animals, then spend your points to bring four animated zoo habitats to life.',
    type: 'game',
    playerMode: 'single',
    appPointsEnabled: true,
    category: 'science',
    subjects: ['Animals', 'Wildlife', 'Visual Recognition'],
    gradeLevels: ['All'],
    customHtmlPath: '/Games/Animal Champion/index.html',
    thumbnail: '/assets/thumbnails/optimized/animal-champion-128.webp',
    dateAdded: '2026-08-18'
  }
];
