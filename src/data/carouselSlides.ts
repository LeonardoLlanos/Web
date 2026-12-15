export interface CarouselSlide {
  id: string;
  imageUrl: string;
  title: string;
  subtitle: string;
  alt: string;
  objectPosition?: string;
}

/**
 * Configuración centralizada del carrusel institucional del Inicio.
 * Para incorporar o reemplazar fotografías en futuras etapas, basta con
 * actualizar o agregar elementos en este arreglo.
 */
export const HOME_CAROUSEL_SLIDES: CarouselSlide[] = [
  {
    id: 'slide-templo-cochabamba',
    imageUrl: '/assets/aistudio/image_49f2c916.png',
    title: 'Fraternidad y Vida Capitular en Cochabamba',
    subtitle: 'Encuentro ceremonial junto a Oficiales, Miembros y Consejos Consultivos del departamento.',
    alt: 'Miembros y Consejeros de la Orden DeMolay Cochabamba reunidos en tenida solemne',
    objectPosition: 'center 32%',
  },
  {
    id: 'slide-confraternizacion',
    imageUrl: '/assets/aistudio/image_69d9f457.png',
    title: 'Unidad de los Capítulos Cochabambinos',
    subtitle: 'Primax «Cochabamba 319» N.º 75003, Mariscal de Ayacucho N.º 75022, Fénix N.º 75027 y Sol del Tunari N.º 75029.',
    alt: 'Jornada de integración departamental de los capítulos DeMolay de Cochabamba con sus estandartes',
    objectPosition: 'center 42%',
  },
  {
    id: 'slide-sala-capitular',
    imageUrl: '/assets/aistudio/image_12a4f0ba.png',
    title: 'Formación de Líderes y Oficialidad',
    subtitle: 'Acompañamiento formativo en valores, servicio y liderazgo juvenil bajo guía del Consejo Consultivo.',
    alt: 'Oficiales y miembros DeMolay junto a sus Tíos Consejeros en sala capitular',
    objectPosition: 'center 28%',
  },
];
