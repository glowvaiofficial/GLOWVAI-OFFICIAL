import React, { useMemo, useState } from 'react';
import { ArrowLeft, ArrowUpDown, Check, ChevronDown, ChevronUp, LayoutGrid, Search, ShoppingBag, X } from 'lucide-react';
import { useApp } from '../../../context/useApp';
import { useLiveCatalog } from '../../../core/data/indianSkincareCatalog';
import { ShopProductCard } from '../shared/ShopProductCard';
import { PcListing } from '../desktop/PcListing';
import { useIsPc } from '../desktop/useIsPc';
import '../styles/shop-category.css';
import '../styles/v2-browse.css';
import { SearchSuggestions } from '../shared/StateScreens';
import { CONCERN_KEYWORDS } from '../lib/firstVisit';
import { getProductThumbUrl } from '../shared/shopUtils';
import { useCatalogWait } from './useCatalogWait';

const CATEGORY_LABELS: Record<string, string> = {
  Serums: 'Serums & Actives',
  Cleansers: 'Cleansers & Washes',
  Moisturizers: 'Moisturizers & Creams',
  Suncare: 'Sunscreen & SPF',
  Treatments: 'Spot Treatments',
};

const CONCERN_CHIPS = [
  { id: 'acne', label: 'Acne' },
  { id: 'hydration', label: 'Hydration' },
  { id: 'brightening', label: 'Glow' },
  { id: 'antiaging', label: 'Firming' },
  { id: 'barrier', label: 'Barrier repair' },
];

type Hay = { name: string; description: string; keyActives: string[] };
const matchesConcern = (p: Hay, id: string | null) => {
  if (!id) return true;
  const kws = CONCERN_KEYWORDS[id];
  const hay = `${p.name} ${p.description} ${p.keyActives.join(' ')}`.toLowerCase();
  return !kws || kws.some((k) => hay.includes(k));
};

const SORT_OPTIONS = [
  { id: 'popularity', label: 'Popularity' },
  { id: 'price_low', label: 'Price: Low to High' },
  { id: 'price_high', label: 'Price: High to Low' },
  { id: 'rating', label: 'Rating' },
];

export const ShopCategoryScreen: React.FC = () => {
  const catalog = useLiveCatalog();
  const { navigate, goBack, activeParams } = useApp();
  const categoryId: string = activeParams?.categoryId ?? activeParams?.id ?? '';

  const isPc = useIsPc();
  const catalogWait = useCatalogWait();
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('popularity');
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [concern, setConcern] = useState<string | null>(null);
  const [ingredient, setIngredient] = useState<string | null>(null);

  // Filter chips come from the products in this category only, so a chip never leads to an empty list on its own.
  const inCat = useMemo(() => catalog.filter((p) => p.category === categoryId), [catalog, categoryId]);
  const concernChips = useMemo(() => CONCERN_CHIPS.filter((c) => inCat.some((p) => matchesConcern(p, c.id))), [inCat]);
  const ingredientChips = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of inCat) for (const a of new Set(p.keyActives.map((x) => x.trim()).filter(Boolean))) counts.set(a, (counts.get(a) ?? 0) + 1);
    return [...counts.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([a]) => a);
  }, [inCat]);

  const categoryLabel = CATEGORY_LABELS[categoryId] ?? categoryId;
  const sortLabel = SORT_OPTIONS.find((s) => s.id === sortBy)?.label;

  // Opened without a known category: offer the real ones instead of an empty list.
  if (!CATEGORY_LABELS[categoryId]) {
    return (
      <div className="shop-screen shop-category">
        <header className="shop-header shop-category-header">
          <button type="button" className="shop-icon-btn" onClick={goBack} aria-label="Go back">
            <ArrowLeft size={20} />
          </button>
          <h1>Categories</h1>
          <button type="button" className="shop-icon-btn" onClick={() => navigate('cart-tab')} aria-label="Open cart">
            <ShoppingBag size={20} />
          </button>
        </header>
        <div className="shop-empty shop-category-pick">
          <span className="shop-empty-icon">
            <LayoutGrid size={24} />
          </span>
          <h3>Pick a category</h3>
          <p>Choose what you'd like to shop.</p>
          <div className="shop-category-pick-list">
            {Object.entries(CATEGORY_LABELS).map(([id, label]) => (
              <button key={id} type="button" className="shop-chip" onClick={() => navigate('shop-category', { categoryId: id })}>
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const q = searchQuery.trim().toLowerCase();
  if (isPc) {
    const inCategory = catalog.filter((p) => p.category === categoryId);
    return (
      <PcListing
        key={categoryId}
        title={categoryLabel}
        subtitle={catalogWait ? undefined : `${inCategory.length} ${inCategory.length === 1 ? 'product' : 'products'} in ${categoryLabel}`}
        crumbs={[
          { label: 'Home', onClick: () => navigate('shop-home') },
          { label: 'All Categories', onClick: () => navigate('shop-browse') },
          { label: categoryLabel },
        ]}
        products={inCategory.filter((p) => !q || p.name.toLowerCase().includes(q) || p.brand.toLowerCase().includes(q))}
        lockedCategory
        scopeChip={q ? { label: `"${searchQuery.trim()}"`, onClear: () => setSearchQuery('') } : null}
        emptyHint={q ? searchQuery.trim() : undefined}
        onOpen={(p) => navigate('shop-product', { productId: p.id })}
        searchSlot={
          <label className="shop-input shop-category-search">
            <Search size={18} />
            <input type="text" placeholder={`Search in ${categoryLabel}`} aria-label={`Search in ${categoryLabel}`} value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} />
            {searchQuery && (
              <button type="button" className="shop-input-clear" onClick={() => setSearchQuery('')} aria-label="Clear search">
                <X size={16} />
              </button>
            )}
          </label>
        }
      />
    );
  }

  const products = catalog.filter((p) => {
    if (p.category !== categoryId) return false;
    if (!matchesConcern(p, concern)) return false;
    if (ingredient && !p.keyActives.some((a) => a.trim() === ingredient)) return false;
    if (!q) return true;
    return p.name.toLowerCase().includes(q) || p.brand.toLowerCase().includes(q);
  }).sort((a, b) => {
    switch (sortBy) {
      case 'price_low':
        return a.price - b.price;
      case 'price_high':
        return b.price - a.price;
      case 'rating':
        return (b.rating ?? 0) - (a.rating ?? 0);
      default:
        // Popularity: the products with the most catalogue reviews first.
        return (b.reviewCount ?? 0) - (a.reviewCount ?? 0);
    }
  });

  return (
    <div className="shop-screen shop-category v2-browse">
      <div className="v2-bluebar">
      <header className="shop-header shop-category-header">
        <button type="button" className="shop-icon-btn" onClick={goBack} aria-label="Go back">
          <ArrowLeft size={20} />
        </button>
        <h1>{categoryLabel}</h1>
        <button type="button" className="shop-icon-btn" onClick={() => navigate('cart-tab')} aria-label="Open cart">
          <ShoppingBag size={20} />
        </button>
      </header>
        <label className="shop-input shop-category-search">
          <Search size={18} />
          <input
            type="text"
            placeholder={`Search in ${categoryLabel}`}
            aria-label={`Search in ${categoryLabel}`}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button type="button" className="shop-input-clear" onClick={() => setSearchQuery('')} aria-label="Clear search">
              <X size={16} />
            </button>
          )}
        </label>
      </div>

      {inCat.length > 0 && (
        <section className="v8b-lens" aria-label={categoryLabel}>
          <span className="v8b-ring">
            <img src={getProductThumbUrl(inCat[0])} alt="" width={88} height={88} loading="lazy" decoding="async" />
          </span>
          <div className="v8b-lens-copy">
            <small>Shop by category</small>
            <h2>{categoryLabel}</h2>
            <span>{inCat.length} {inCat.length === 1 ? 'product' : 'products'}</span>
          </div>
        </section>
      )}

      {(concernChips.length > 0 || ingredientChips.length > 0) && (
        <div className="v8b-filters">
          {concernChips.length > 0 && (
            <div className="v8b-chiprow" role="group" aria-label="Skin concern">
              <span className="v8b-chiplabel">Concern</span>
              {concernChips.map((c) => (
                <button key={c.id} type="button" className={`v8b-chip${concern === c.id ? ' is-on' : ''}`} aria-pressed={concern === c.id} onClick={() => setConcern(concern === c.id ? null : c.id)}>
                  {c.label}
                </button>
              ))}
            </div>
          )}
          {ingredientChips.length > 0 && (
            <div className="v8b-chiprow" role="group" aria-label="Ingredient">
              <span className="v8b-chiplabel">Ingredient</span>
              {ingredientChips.map((a) => (
                <button key={a} type="button" className={`v8b-chip${ingredient === a ? ' is-on' : ''}`} aria-pressed={ingredient === a} onClick={() => setIngredient(ingredient === a ? null : a)}>
                  {a}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="shop-category-toolbar">
        <div className="shop-category-sort-row">
          <span className="shop-category-count">{catalogWait ? '' : `${products.length} ${products.length === 1 ? 'product' : 'products'}`}</span>
          <div className="shop-category-sort">
            <button
              type="button"
              className="shop-category-sort-btn"
              aria-expanded={sortMenuOpen}
              onClick={() => setSortMenuOpen((v) => !v)}
            >
              <ArrowUpDown size={14} />
              {sortLabel}
              {sortMenuOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>

            {sortMenuOpen && (
              <div className="shop-category-sort-menu">
                {SORT_OPTIONS.map((opt) => {
                  const isActive = sortBy === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className={`shop-category-sort-item${isActive ? ' is-active' : ''}`}
                      onClick={() => {
                        setSortBy(opt.id);
                        setSortMenuOpen(false);
                      }}
                    >
                      {opt.label}
                      {isActive && <Check size={16} />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      <main className="shop-category-main">
        {catalogWait ?? (products.length === 0 ? (
          <div className="shop-empty v2-empty">
            <span className="shop-empty-icon">
              <Search size={24} />
            </span>
            <h3>No products found</h3>
            <p>{searchQuery ? `Nothing matches "${searchQuery}" in ${categoryLabel}.` : `No products in ${categoryLabel} yet.`}</p>
            <SearchSuggestions />
            {searchQuery && (
              <button type="button" className="shop-btn-primary" onClick={() => setSearchQuery('')}>
                Clear search
              </button>
            )}
            {(concern || ingredient) && (
              <button type="button" className="shop-btn-secondary" onClick={() => { setConcern(null); setIngredient(null); }}>
                Clear filters
              </button>
            )}
            <button type="button" className="v8b-scanlink" onClick={() => navigate('scan-tab')}>
              Not sure what suits you? Skin scan is in the GlowVai app
            </button>
          </div>
        ) : (
          <div className="shop-product-grid">
            {products.map((product) => (
              <ShopProductCard
                key={product.id}
                product={product}
                onOpen={(p) => navigate('shop-product', { productId: p.id })}
              />
            ))}
          </div>
        ))}
      </main>
    </div>
  );
};
