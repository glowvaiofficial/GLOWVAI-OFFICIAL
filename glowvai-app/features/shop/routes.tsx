import type { ComponentType } from 'react';
import { lazyScreen } from '../../core/perf/lazyScreen';
import type { PortedScreenName } from '../../core/routes/names';
import './shop.css';
import { ShopHomeScreen } from './screens/ShopHomeScreen';
const ShopBrowseScreen = lazyScreen(() => import('./screens/ShopBrowseScreen'), 'ShopBrowseScreen');
const ShopCategoryScreen = lazyScreen(() => import('./screens/ShopCategoryScreen'), 'ShopCategoryScreen');
const ShopProductScreen = lazyScreen(() => import('./screens/ShopProductScreen'), 'ShopProductScreen');
const ShopProductReviewsScreen = lazyScreen(() => import('./screens/ShopProductReviewsScreen'), 'ShopProductReviewsScreen');
const ShopSearchFiltersScreen = lazyScreen(() => import('./screens/ShopSearchFiltersScreen'), 'ShopSearchFiltersScreen');
const ShopWishlistScreen = lazyScreen(() => import('./screens/ShopWishlistScreen'), 'ShopWishlistScreen');
import '../../responsive/shop-ported.css';
import './styles/v2-shared.css';
import './styles/v3-phone.css';

export const routes: Partial<Record<PortedScreenName, ComponentType>> = {
  'shop-home': ShopHomeScreen,
  'shop-browse': ShopBrowseScreen,
  'shop-category': ShopCategoryScreen,
  'shop-product': ShopProductScreen,
  'shop-product-reviews': ShopProductReviewsScreen,
  'shop-search-filters': ShopSearchFiltersScreen,
  'shop-wishlist': ShopWishlistScreen,
};
