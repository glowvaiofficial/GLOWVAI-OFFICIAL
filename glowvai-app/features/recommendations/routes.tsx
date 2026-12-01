import type { ComponentType } from 'react';
import { lazyScreen } from '../../core/perf/lazyScreen';
import type { PortedScreenName } from '../../core/routes/names';
const RecommendationOverviewScreen = lazyScreen(() => import('./RecommendationOverviewScreen'), 'RecommendationOverviewScreen');
const RoutinePrescriberScreen = lazyScreen(() => import('./RoutinePrescriberScreen'), 'RoutinePrescriberScreen');
const IngredientAuditScreen = lazyScreen(() => import('./IngredientAuditScreen'), 'IngredientAuditScreen');
const PatchTestGuideScreen = lazyScreen(() => import('./PatchTestGuideScreen'), 'PatchTestGuideScreen');
const RoutineCheckoutScreen = lazyScreen(() => import('./RoutineCheckoutScreen'), 'RoutineCheckoutScreen');
import './recommendations.css';

export const routes: Partial<Record<PortedScreenName, ComponentType>> = {
  'recommend-overview': RecommendationOverviewScreen,
  'recommend-routine': RoutinePrescriberScreen,
  'recommend-ingredients': IngredientAuditScreen,
  'recommend-patch-test': PatchTestGuideScreen,
  'recommend-checkout': RoutineCheckoutScreen,
};
