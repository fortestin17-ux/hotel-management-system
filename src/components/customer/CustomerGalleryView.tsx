import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Property } from '../../types/hotel';
import { 
  hero_coastal_resort, 
  room_ocean_suite, 
  room_timber_chalet, 
  room_boutique_deluxe, 
  property_alpine_lodge, 
  amenity_spa_wellness,
  dining_sample_restaurant
} from '../../assets/images';
import { X, ChevronLeft, ChevronRight, Maximize2 } from 'lucide-react';

interface CustomerGalleryViewProps {
  property: Property;
}

interface GalleryImageItem {
  id: string;
  src: string;
  category: 'rooms' | 'dining' | 'spa' | 'grounds';
  titleKey: string;
  captionKey: string;
}

export const CustomerGalleryView: React.FC<CustomerGalleryViewProps> = () => {
  const { t } = useTranslation();
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const galleryItems: GalleryImageItem[] = [
    {
      id: 'g1',
      src: hero_coastal_resort,
      category: 'grounds',
      titleKey: t('gallery.g1Title'),
      captionKey: t('gallery.g1Caption')
    },
    {
      id: 'g2',
      src: room_ocean_suite,
      category: 'rooms',
      titleKey: t('gallery.g2Title'),
      captionKey: t('gallery.g2Caption')
    },
    {
      id: 'g3',
      src: dining_sample_restaurant,
      category: 'dining',
      titleKey: t('gallery.g3Title'),
      captionKey: t('gallery.g3Caption')
    },
    {
      id: 'g4',
      src: amenity_spa_wellness,
      category: 'spa',
      titleKey: t('gallery.g4Title'),
      captionKey: t('gallery.g4Caption')
    },
    {
      id: 'g5',
      src: room_boutique_deluxe,
      category: 'rooms',
      titleKey: t('gallery.g5Title'),
      captionKey: t('gallery.g5Caption')
    },
    {
      id: 'g6',
      src: property_alpine_lodge,
      category: 'grounds',
      titleKey: t('gallery.g6Title'),
      captionKey: t('gallery.g6Caption')
    },
    {
      id: 'g7',
      src: room_timber_chalet,
      category: 'rooms',
      titleKey: t('gallery.g7Title'),
      captionKey: t('gallery.g7Caption')
    }
  ];

  const filteredItems = activeCategory === 'all' 
    ? galleryItems 
    : galleryItems.filter(item => item.category === activeCategory);

  const currentLightboxItem = lightboxIndex !== null ? filteredItems[lightboxIndex] : null;

  const handlePrev = () => {
    if (lightboxIndex === null) return;
    setLightboxIndex(lightboxIndex === 0 ? filteredItems.length - 1 : lightboxIndex - 1);
  };

  const handleNext = () => {
    if (lightboxIndex === null) return;
    setLightboxIndex(lightboxIndex === filteredItems.length - 1 ? 0 : lightboxIndex + 1);
  };

  return (
    <div className="space-y-10 animate-in fade-in duration-200">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-emerald-800 dark:text-emerald-400 block">
            {t('gallery.badge')}
          </span>
          <h1 className="text-3xl font-bold font-display text-slate-900 dark:text-white">
            {t('gallery.title')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {t('gallery.subtitle')}
          </p>
        </div>

        {/* Category Filters */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl overflow-x-auto">
          {[
            { key: 'all', label: t('categories.all') },
            { key: 'rooms', label: t('nav.rooms') },
            { key: 'dining', label: t('nav.dining') },
            { key: 'spa', label: t('experiences.spa') },
            { key: 'grounds', label: t('gallery.groundsCategory') }
          ].map(cat => (
            <button
              key={cat.key}
              onClick={() => { setActiveCategory(cat.key); setLightboxIndex(null); }}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                activeCategory === cat.key
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-bold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Responsive Image Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
        {filteredItems.map((item, idx) => (
          <div
            key={item.id}
            onClick={() => setLightboxIndex(idx)}
            className="group relative aspect-4/3 rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-800 shadow-xs cursor-pointer border border-slate-200 dark:border-slate-800"
          >
            <img 
              src={item.src} 
              alt={item.titleKey} 
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" 
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity p-4 flex flex-col justify-end text-white space-y-1">
              <span className="font-bold text-sm block">{item.titleKey}</span>
              <span className="text-[11px] text-slate-300 line-clamp-1 font-light">{item.captionKey}</span>
              <Maximize2 className="w-4 h-4 text-emerald-400 absolute top-3 right-3" />
            </div>
          </div>
        ))}
      </div>

      {/* Lightbox Modal */}
      {currentLightboxItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4">
          <div className="relative max-w-4xl w-full space-y-4">
            
            {/* Close Button */}
            <button
              onClick={() => setLightboxIndex(null)}
              className="absolute -top-10 right-0 p-2 text-white hover:text-amber-400 transition-colors cursor-pointer"
            >
              <X className="w-6 h-6" />
            </button>

            {/* Image Box */}
            <div className="relative aspect-16/9 rounded-2xl overflow-hidden shadow-2xl bg-black border border-white/10">
              <img 
                src={currentLightboxItem.src} 
                alt={currentLightboxItem.titleKey} 
                className="w-full h-full object-contain" 
              />
              
              {/* Prev / Next controls */}
              <button
                onClick={handlePrev}
                className="absolute left-3 top-1/2 -translate-y-1/2 p-2 bg-black/50 hover:bg-black/80 text-white rounded-full transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
              <button
                onClick={handleNext}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-2 bg-black/50 hover:bg-black/80 text-white rounded-full transition-colors cursor-pointer"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
            </div>

            {/* Caption */}
            <div className="text-center text-white space-y-1">
              <h3 className="font-bold text-lg font-display">{currentLightboxItem.titleKey}</h3>
              <p className="text-xs text-slate-300 font-light">{currentLightboxItem.captionKey}</p>
            </div>

          </div>
        </div>
      )}

    </div>
  );
};
