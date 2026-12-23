import { SearchSuggestions, OutOfStockSimilar } from '../shared/StateScreens';
import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ChevronRight, FlaskConical, Heart, Minus, PackageSearch, Plus, RotateCcw, Share2, ShieldCheck, ShoppingBag, Star, Truck, Zap } from 'lucide-react';
import { useApp } from '../../../context/useApp';
import { RETURN_WINDOW_DAYS } from '@/lib/shop/settings/rules';
import { useLiveCatalog } from '../../../core/data/indianSkincareCatalog';
import { useCartStore } from '../../../core/state/cartStore';
import { formatRupee, getDiscountPercent, getProductImageUrl } from '../shared/shopUtils';
import { defaultVariant, isSellable, lineKeyOf, variantStockState, type Variant } from '../../../../lib/shop/variants';
import { productShareUrl } from '../../../../lib/shop/productShare';
import { showSubscribePanel } from '../../../../lib/shop/subscribable';
import { ProductReviews } from '../../reviews/ProductReviews';
import { rememberProductViewed } from '../lib/recentlyViewed';
import { SubscribePanel } from '../../profile/SubscriptionsScreen';

// Most units one customer can add in one go (the server enforces the same cap).
const MAX_QTY = 10;
import { ShopProductCard } from '../shared/ShopProductCard';
import { useAddressStore } from '../../commerce/lib/addressStore';
import { areaCheck, isValidPincode } from '../../commerce/lib/areaCheck';
import { useAreaCheck } from '../../commerce/lib/useAreaCheck';
import { CARD_TAG } from '../availability/availabilityRules';
import { useAvailability, useProductAvailability } from '../availability/useAvailability';
import { PcProduct } from '../desktop/PcProduct';
import { useIsPc } from '../desktop/useIsPc';
import { useCatalogWait } from './useCatalogWait';
import '../styles/shop-product.css';
import '../styles/v2-product.css';

// Shop category ids mapped to the names used on the browse screen.
const CATEGORY_LABELS: Record<string, string> = {
  Serums: 'Serums & Actives',
  Cleansers: 'Cleansers & Washes',
  Moisturizers: 'Moisturizers & Creams',
  Suncare: 'Sunscreen & SPF',
  Treatments: 'Spot Treatments',
};

// Everything on this screen comes from the product's own catalogue entry. Sections without data are not shown.
export const ShopProductScreen: React.FC = () => {
  const catalog = useLiveCatalog();
  const isPc = useIsPc();
  const catalogWait = useCatalogWait();
  const { navigate, goBack, activeParams, currentAddress, wishlist, toggleWishlist, showToast } = useApp();
  const rawId = activeParams?.productId ?? activeParams?.id;
  const productId = typeof rawId === 'string' ? rawId : undefined;
  const product = catalog.find((p) => p.id === productId);

  const cartTotalCount = useCartStore((state) => state.totalCount);
  // Units of this product in the bag, across its sizes or shades.
  const inCartCount = useCartStore((state) => (product ? Object.values(state.items).filter((i) => i.productId === product.id).reduce((n, i) => n + i.quantity, 0) : 0));
  const addItem = useCartStore((state) => state.addItem);
  const incrementItem = useCartStore((state) => state.incrementItem);
  const decrementItem = useCartStore((state) => state.decrementItem);
  const cartItems = useCartStore((state) => state.items);

  const [quantity, setQuantity] = useState(1);
  const [variantId, setVariantId] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const [pin, setPin] = useState('');
  const [pinState, setPinState] = useState<'idle' | 'ok' | 'invalid'>('idle');
  // Products with sizes, shades or packs: the selected option drives price, MRP, stock and the cart line.
  const options: Variant[] | null = product?.variants && product.variants.length > 0 ? product.variants : null;
  const selected: Variant | null = options ? options.find((v) => v.id === variantId) ?? defaultVariant(options) : null;
  // Can an open store near the customer supply this product (and option)? The pincode typed below is asked separately.
  const nearby = useProductAvailability(product?.id ?? '', selected?.id);
  const typedPin = useAvailability(product ? [{ productId: product.id, variantId: selected?.id }] : [], pinState === 'ok' ? pin : null);
  const typedArea = useAreaCheck(pinState === 'ok' ? pin : null);
  const hasSavedAddress = useAddressStore((s) => s.addresses.length > 0);
  const similar = useMemo(() => {
    if (!product) return [];
    const same = catalog.filter((c) => c.id !== product.id && c.category === product.category);
    const other = catalog.filter((c) => c.id !== product.id && c.category !== product.category);
    return [...same, ...other].slice(0, 12);
  }, [catalog, product]);

  // Open each product at the top, not at the scroll position of the list it was opened from.
  useEffect(() => {
    document.querySelector('.glowvai-root .screen-content')?.scrollTo?.(0, 0);
    window.scrollTo(0, 0);
    setQuantity(1);
    setVariantId(null);
    setImageFailed(false);
    setPin('');
    setPinState('idle');
  }, [productId]);

  // Remembered for "Continue browsing" (ids only, on this device).
  useEffect(() => {
    if (product) rememberProductViewed(product.id);
  }, [product?.id]);

  if (!product) {
    return (
      <div className="shop-screen shop-product">
        <header className="shop-header">
          <button type="button" className="shop-icon-btn" onClick={goBack} aria-label="Go back">
            <ArrowLeft size={18} />
          </button>
        </header>
        {catalogWait ?? (
          <div className="shop-empty">
            <span className="shop-empty-icon">
              <PackageSearch size={24} />
            </span>
            <h3>Product not found</h3>
            <p>This product is unavailable right now.</p>
            <button type="button" className="shop-btn-primary" onClick={goBack}>
              Go back
            </button>
          </div>
        )}
      </div>
    );
  }

  const price = selected ? selected.price : product.price;
  const mrp = selected ? selected.mrp : product.originalPrice;
  const discount = selected ? (mrp > price ? Math.round(((mrp - price) / mrp) * 100) : 0) : getDiscountPercent(product);
  const stockState = selected ? variantStockState(selected) : null;
  const canBuy = selected ? isSellable(selected) : true;
  // Sold out everywhere is said first; this is about the customer's own area.
  const awayNearby = canBuy && nearby.state === 'unavailable';
  const canAdd = canBuy && !awayNearby;
  // Subscribe is offered only for products the admin marked subscribable (the server refuses the rest).
  const showSubscribe = showSubscribePanel(product);
  // Units known to be left, or null when the shop does not track them.
  const stockLeft = selected ? selected.stock : typeof product.stock === 'number' ? product.stock : null;
  const maxQty = stockLeft !== null ? Math.max(1, Math.min(MAX_QTY, stockLeft)) : MAX_QTY;
  const qty = Math.min(quantity, maxQty);
  const optionNoun = selected ? selected.label : product.volume;

  // Units of the chosen size or shade already in the bag: the sticky bar turns into a stepper for it.
  const lineKey = lineKeyOf(product.id, selected ? selected.id : undefined);
  const lineQty = cartItems[lineKey]?.quantity ?? 0;
  const savings = mrp > price ? mrp - price : 0;
  const heroImage = getProductImageUrl(product);
  const awayAtPin = pinState === 'ok' && (typedArea.state === 'unserved' || typedPin.viewOf(product.id, selected?.id).state === 'unavailable');
  const isWishlisted = wishlist.includes(product.id);
  const deliverTo = [currentAddress?.area, currentAddress?.city].filter(Boolean).join(', ');
  const categoryLabel = CATEGORY_LABELS[product.category] ?? product.category;

  const handleShare = async () => {
    // The canonical link to this product. Opening it on a cold load lands on this product (App.tsx reads ?product=).
    const url = productShareUrl(product.id);
    const text = `${product.brand} ${product.name} on GlowVai`;
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: product.name, text, url });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        showToast('Product link copied to your clipboard');
      } else {
        showToast("Sharing isn't available in this browser");
      }
    } catch (error) {
      if ((error as { name?: string })?.name !== 'AbortError') showToast("Couldn't share this product");
    }
  };

  const handleAddToCart = () => {
    if (!canAdd) return;
    const line = selected
      ? { productId: product.id, variantId: selected.id, variantLabel: selected.label, price: selected.price, mrp: selected.mrp }
      : { productId: product.id, price: product.price, mrp: product.originalPrice };
    const room = Math.max(0, maxQty - lineQty);
    if (room === 0) {
      showToast(`You already have ${lineQty} in your cart, the most you can add`);
      return;
    }
    for (let i = 0; i < Math.min(qty, room); i++) {
      addItem({ name: product.name, brand: product.brand, image: heroImage, ...line });
    }
  };

  const handleBuyNow = () => {
    handleAddToCart();
    navigate('cart-tab');
  };

  const openReviews = () => navigate('shop-product-reviews', { productId: product.id });

  const variantsNode = (
    options && selected ? (
      <fieldset className="shop-product-variants">
        <legend className="shop-variants-legend">Choose an option</legend>
        <div className="shop-variants-grid">
          {options.map((v) => {
            const sellable = isSellable(v);
            const checked = v.id === selected.id;
            return (
              <label key={v.id} className={`shop-variant${checked ? ' is-selected' : ''}${sellable ? '' : ' is-out'}`}>
                <input
                  type="radio"
                  name={`variant-${product.id}`}
                  value={v.id}
                  checked={checked}
                  disabled={!sellable}
                  onChange={() => setVariantId(v.id)}
                />
                <span className="shop-variant-label">{v.label}</span>
                <span className="shop-variant-price">{formatRupee(v.price)}</span>
                {!sellable && <span className="shop-variant-out">Out of stock</span>}
              </label>
            );
          })}
        </div>
      </fieldset>
    ) : null
  );

  const nearbyNode = awayNearby ? (
    <p className="shop-product-stock is-out" role="status">
      {CARD_TAG} right now.{' '}
      <button type="button" className="shop-product-reviews-link" onClick={() => navigate(hasSavedAddress ? 'address-list' : 'location-setup')}>
        Change location
      </button>
    </p>
  ) : null;

  const subscribeNode = canBuy && showSubscribe ? <SubscribePanel productId={product.id} productName={product.name} variantId={selected?.id ?? null} /> : null;

  if (isPc) {
    return (
      <PcProduct
        key={product.id}
        product={product}
        catalog={catalog}
        categoryLabel={categoryLabel}
        heroImage={heroImage}
        price={price}
        mrp={mrp}
        discount={discount}
        optionNoun={optionNoun}
        hasOptions={Boolean(options)}
        stockState={stockState}
        canBuy={canBuy}
        nearbyNode={nearbyNode}
        variantId={selected?.id ?? null}
        qty={qty}
        maxQty={maxQty}
        setQuantity={setQuantity}
        inCartCount={inCartCount}
        cartTotalCount={cartTotalCount}
        isWishlisted={isWishlisted}
        deliverTo={deliverTo}
        variantsNode={variantsNode}
        subscribeNode={subscribeNode}
        navigate={navigate}
        onToggleWishlist={() => toggleWishlist(product.id)}
        onShare={handleShare}
        onAdd={handleAddToCart}
        onBuyNow={handleBuyNow}
      />
    );
  }

  return (
    <div className="shop-screen shop-product gvp8">
      <header className="shop-header">
        <button type="button" className="shop-icon-btn" onClick={goBack} aria-label="Go back">
          <ArrowLeft size={18} />
        </button>

        <span className="shop-product-crumb">{categoryLabel}</span>

        <div className="shop-header-actions">
          <button type="button" className="shop-icon-btn" onClick={handleShare} aria-label="Share product">
            <Share2 size={18} />
          </button>
          <button
            type="button"
            className={`shop-icon-btn shop-product-save${isWishlisted ? ' is-saved' : ''}`}
            onClick={() => toggleWishlist(product.id)}
            aria-pressed={isWishlisted}
            aria-label={isWishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
          >
            <Heart size={18} fill={isWishlisted ? 'currentColor' : 'none'} />
          </button>
          <button
            type="button"
            className="shop-icon-btn shop-product-cart"
            onClick={() => navigate('cart-tab')}
            aria-label={`Cart, ${cartTotalCount} items`}
          >
            <ShoppingBag size={18} />
            {cartTotalCount > 0 && <span className="shop-icon-count">{cartTotalCount}</span>}
          </button>
        </div>
      </header>

      <div className="shop-product-layout">
        <section className="shop-product-gallery">
          <div className="shop-product-hero gvp8-lens">
            {discount > 0 && <span className="shop-product-hero-off">{discount}% OFF</span>}
            <span className="gvp8-brandtag">{product.brand}</span>
            {heroImage && !imageFailed ? (
              <img src={heroImage} alt={product.name} width={800} height={800} decoding="async" onError={() => setImageFailed(true)} />
            ) : (
              <span className="shop-product-hero-fallback">{product.brand}</span>
            )}
          </div>
        </section>

        <aside className="shop-product-buy" aria-label="Buy">
          <div className="shop-product-panel">
            <span className="shop-product-maker">{product.brand}</span>
            <h1 className="shop-product-title">{product.name}</h1>
            {(categoryLabel || product.keyActives.length > 0) && (
              <ul className="gvp8-tags" aria-label="Category and key actives">
                {categoryLabel && <li className="is-cat">{categoryLabel}</li>}
                {product.keyActives.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            )}
            <p className="shop-product-desc">{product.description}</p>

            {product.rating !== null && product.reviewCount !== null && (
              <div className="shop-product-rating-row">
                <span className="shop-product-rating">
                  <Star size={12} fill="currentColor" />
                  {product.rating.toFixed(1)}
                </span>
                <button type="button" className="shop-product-reviews-link" onClick={openReviews}>
                  {product.reviewCount.toLocaleString('en-IN')} {product.reviewCount === 1 ? 'review' : 'reviews'}
                  <ChevronRight size={14} />
                </button>
              </div>
            )}

            {variantsNode}

            <div className="shop-product-pricebar gvp8-pricebar">
              <span className="shop-product-price-now">{formatRupee(price)}</span>
              {mrp > price && <span className="shop-product-price-mrp">MRP {formatRupee(mrp)}</span>}
              {discount > 0 && <span className="shop-product-off">{discount}% OFF</span>}
            </div>
            {savings > 0 && <p className="gvp8-save">You save {formatRupee(savings * qty)}</p>}
            <p className="shop-product-tax">Inclusive of all taxes · {optionNoun}</p>
            {nearbyNode}
            {stockState && !awayNearby && (
              <p className={`shop-product-stock is-${stockState.state}`} role="status" aria-live="polite">
                {stockState.state === 'out' ? 'Out of stock' : stockState.state === 'low' ? `Only ${stockState.count} left` : 'In stock'}
              </p>
            )}

            <div className="shop-product-qty-row">
              <span className="shop-product-qty-label">Quantity</span>
              <div className="shop-product-qty">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, Math.min(q, maxQty) - 1))}
                  disabled={qty <= 1}
                  aria-label="Decrease quantity"
                >
                  <Minus size={14} />
                </button>
                <span aria-live="polite">{qty}</span>
                <button type="button" onClick={() => setQuantity((q) => Math.min(q, maxQty) + 1)} disabled={qty >= maxQty} aria-label="Increase quantity">
                  <Plus size={14} />
                </button>
              </div>
            </div>

            <div className="shop-product-actions">
              <button type="button" className="shop-btn-primary shop-product-add-btn" onClick={handleAddToCart} disabled={!canAdd}>
                <ShoppingBag size={18} />
                {canAdd ? `Add to cart · ${formatRupee(price * qty)}` : canBuy ? CARD_TAG : 'Out of stock'}
              </button>
              <button type="button" className="shop-btn-secondary shop-product-buynow" onClick={handleBuyNow} disabled={!canAdd}>
                Buy now
              </button>
            </div>

            {!canBuy && <OutOfStockSimilar product={product} />}

            {inCartCount > 0 && (
              <button type="button" className="shop-product-incart" onClick={() => navigate('cart-tab')}>
                {inCartCount} in your cart
                <span>
                  View cart
                  <ChevronRight size={14} />
                </span>
              </button>
            )}
          </div>

          {product.deliveryMinutes !== null && !awayNearby && (
            <div className="shop-product-eta">
              <span className="shop-product-eta-icon">
                <Zap size={18} fill="currentColor" />
              </span>
              <div>
                <p className="shop-product-eta-title">Delivered in {product.deliveryMinutes} minutes</p>
                {deliverTo && <p className="shop-product-eta-sub">to {deliverTo}</p>}
              </div>
            </div>
          )}
        </aside>

        {product.keyActives.length > 0 && (
          <section className="shop-product-panel shop-product-more gvp8-actives">
            <h2 className="shop-product-section-title">Key actives</h2>
            <ul className="shop-product-actives">
              {product.keyActives.map((active) => (
                <li key={active}>
                  <FlaskConical size={14} />
                  {active}
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="shop-product-panel shop-product-more">
          <h2 className="shop-product-section-title">Product details</h2>
          <dl className="shop-product-specs">
            <div>
              <dt>Brand</dt>
              <dd>{product.brand}</dd>
            </div>
            <div>
              <dt>Category</dt>
              <dd>
                <button type="button" onClick={() => navigate('shop-category', { categoryId: product.category })}>
                  {categoryLabel}
                </button>
              </dd>
            </div>
            <div>
              <dt>{options ? 'Option' : 'Size'}</dt>
              <dd>{optionNoun}</dd>
            </div>
          </dl>
          <div className="shop-product-acc-divider" />
          <button type="button" className="shop-product-acc-btn" onClick={openReviews}>
            <span>Ratings &amp; reviews{product.reviewCount ? ` (${product.reviewCount.toLocaleString('en-IN')})` : ''}</span>
            <ChevronRight size={18} />
          </button>
        </section>

        <section className="shop-product-panel v2p-check" aria-label="Check delivery">
          <h2 className="shop-product-section-title">Check delivery</h2>
          <form
            className="v2p-check-form"
            onSubmit={(e) => {
              e.preventDefault();
              setPinState(isValidPincode(pin) ? 'ok' : 'invalid');
              // Pressing Check again after a failed check asks again.
              void areaCheck.request(pin);
            }}
            noValidate
          >
            <input value={pin} onChange={(e) => { setPin(e.target.value.replace(/\D/g, '').slice(0, 6)); setPinState('idle'); }} inputMode="numeric" placeholder="Enter 6-digit pincode" aria-label="Pincode" />
            <button type="submit" className="shop-btn-primary">Check</button>
          </form>
          {pinState !== 'idle' && (
            <p className={`v2p-check-msg is-${awayAtPin ? 'bad' : pinState === 'invalid' ? 'invalid' : typedArea.state === 'served' ? 'ok' : 'wait'}`} role="status">
              {awayAtPin ? 'This product is unavailable near this pincode right now.' : pinState === 'invalid' ? 'Enter a valid 6-digit pincode.' : typedArea.state === 'served' ? 'Delivery is available to this pincode.' : typedArea.state === 'checking' ? 'Checking…' : 'We could not check this pincode right now. Try again in a moment.'}
            </p>
          )}
          <div className="v2p-trust">
            <span><Truck size={18} aria-hidden="true" />Delivery from a nearby store</span>
            <span><ShieldCheck size={18} aria-hidden="true" />Cash on delivery</span>
            <span><RotateCcw size={18} aria-hidden="true" />{RETURN_WINDOW_DAYS}-day return window</span>
          </div>
        </section>

        {subscribeNode}

        {product.rating !== null && product.reviewCount !== null && (
          <button type="button" className="gvp8-reviewsum" onClick={openReviews}>
            <span className="gvp8-reviewsum-score">
              <b>{product.rating.toFixed(1)}</b>
              <Star size={16} fill="currentColor" />
            </span>
            <span className="gvp8-reviewsum-copy">
              <b>Rated by {product.reviewCount.toLocaleString('en-IN')} {product.reviewCount === 1 ? 'customer' : 'customers'}</b>
              <small>Read all ratings and reviews</small>
            </span>
            <ChevronRight size={18} />
          </button>
        )}

        <section className="shop-product-reviews-block" aria-label="Customer reviews" style={{ padding: '16px' }}>
          <ProductReviews productId={product.id} />
        </section>

        {similar.length > 0 && (
          <section className="v2p-rail gvp8-rail" aria-label="Similar products">
            <h2>Similar products</h2>
            <div className="v2p-rail-row">
              {similar.map((sp) => (
                <ShopProductCard key={sp.id} product={sp} rich onOpen={(x) => navigate('shop-product', { productId: x.id })} />
              ))}
            </div>
          </section>
        )}
      </div>

      <div className={`shop-product-buybar gvp8-bar${lineQty > 0 && canAdd ? ' is-stepper' : ''}`}>
        <div className="shop-product-buybar-price">
          <div>
            <span className="shop-product-price-now">{formatRupee(price)}</span>
            {mrp > price && <span className="shop-product-price-mrp">{formatRupee(mrp)}</span>}
          </div>
          <small>
            {inCartCount > 0
              ? `${inCartCount} in your cart`
              : [discount > 0 ? `${discount}% OFF` : '', product.deliveryMinutes && !awayNearby ? `Delivered in ${product.deliveryMinutes} mins` : ''].filter(Boolean).join(' · ')}
          </small>
        </div>
        {lineQty > 0 && canAdd ? (
          <>
            <span className="gvp8-stepper" role="group" aria-label={`${lineQty} in your cart`}>
              <button type="button" onClick={() => decrementItem(lineKey)} aria-label="Remove one">
                <Minus size={16} />
              </button>
              <b aria-live="polite">{lineQty}</b>
              <button type="button" onClick={() => incrementItem(lineKey)} disabled={lineQty >= maxQty} aria-label="Add one more">
                <Plus size={16} />
              </button>
            </span>
            <button type="button" className="shop-btn-primary shop-product-buybar-btn gvp8-go" onClick={() => navigate('cart-tab')}>
              View cart
            </button>
          </>
        ) : (
          <button type="button" className="shop-btn-primary shop-product-buybar-btn" onClick={handleAddToCart} disabled={!canAdd}>
            {canAdd ? 'Add to cart' : canBuy ? CARD_TAG : 'Out of stock'}
          </button>
        )}
      </div>
    </div>
  );
};
