import { put, select } from "redux-saga/effects";

import PopupSettingModel from "@entrypoints/core/Models/PopupSettingModel.ts";
import ExtensionStorageManager from "@entrypoints/core/services/storage/ExtensionStorageManager.ts";
import DomNodeManager from "@entrypoints/core/services/dom/DomNodeManager.ts";
import { FreezeSelect } from "@entrypoints/core/services/FreezeSelect.ts";
import { sagaEnhancer } from "@entrypoints/core/libs/sagaEnhancer.ts";
import type { PopupRectChange } from "@entrypoints/shared/types/popupWindow";
import { fitPopupRectIntoWindow } from "@entrypoints/shared/utils/popupWindowLayout";
import {
  clearAllActiveIcons,
  closeLauncherActiveIcon,
  forceLauncherActiveIcon,
  setFeaturePopupPosition,
  setLauncherIconOrder,
  setLocalAppSetting,
  setMinimizedLauncherPosition,
  setTargetLocked,
  setViewType,
  syncSharedSettings,
  toggleFeatureMinimized,
  toggleFeatureVisibility,
  toggleLauncherActiveIcon,
  userEventHoverConfirm,
  userEventSelectConfirm,
} from "@entrypoints/content/store/app/app.slice.ts";
import { closeNoteForm } from "@entrypoints/content/store/notes/notes.slice";
import { closeElementCompare } from "@entrypoints/content/store/elementCompare/elementCompare.slice";
import { closeElementDetails } from "@entrypoints/content/store/elementDetails/elementDetails.slice";

const freezeSelect = new FreezeSelect();

/** Lets hover follow the pointer again; the next click picks a new source element. */
export const unlockTarget = () => {
  freezeSelect.reset();
};

/** Forget the source element and any locked target (the inspector was closed). */
export const resetElementSelection = () => {
  freezeSelect.reset();
  DomNodeManager.setIsFirstNodeSelected(false);
  DomNodeManager.remove("selectedElement");
};

export const onUpdateEventPreventDefaultWatcher = sagaEnhancer(function* updateEventPreventDefaultWatcher(data) {
  PopupSettingModel.setPreventDefault(data.payload.preventDefault);

  yield ExtensionStorageManager.changePreventDefault(data.payload.preventDefault);
});

export const onUpdateInspectorViewTypeWatcher = sagaEnhancer(function* updateInspectorViewTypeWatcher(data) {
  yield ExtensionStorageManager.changeViewType(data.payload);

  yield put(setViewType(data.payload));
});

export const onUpdateAppSettingWatcher = sagaEnhancer(function* updateAppSettingWatcherFn() {
  const { app } = yield select();

  const settings = yield ExtensionStorageManager.getState();
  yield ExtensionStorageManager.setState({
    ...(settings as any),
    user: app.user,
    settings: app.settings,
  });
});

export const onUserEventSelectWatcher = sagaEnhancer(function* userEventSelectWatcherFn({ type: userEventType }) {
  freezeSelect.precessFreeze(true);

  if (freezeSelect.isFreeze) {
    yield put(setTargetLocked(true));
    return;
  }

  yield put(setTargetLocked(false));

  const oldSelectedElement = DomNodeManager.get("selectedElement");
  let selectedElement;

  if (freezeSelect.isManualUnfreeze) {
    selectedElement = oldSelectedElement || DomNodeManager.get("candidateToSelectedElement");
    freezeSelect.manualFreeze();
  } else {
    selectedElement = DomNodeManager.get("candidateToSelectedElement");
  }

  DomNodeManager.setIsFirstNodeSelected(true);

  DomNodeManager.update({ selectedElement });
  yield put(userEventSelectConfirm());
  // update hover when select and freeze element
  DomNodeManager.update({ hoverElement: DomNodeManager.get("candidateToHoverElement") });
  yield put(userEventHoverConfirm());
});

export const onUserEventHoverWatcher = sagaEnhancer(function* userEventHoverWatcherFn({ type: userEventType }) {
  freezeSelect.precessFreeze(false);

  if (freezeSelect.isFreeze) {
    return;
  }

  DomNodeManager.update({ hoverElement: DomNodeManager.get("candidateToHoverElement") });
  yield put(userEventHoverConfirm());
  return;
});

export const onInitAppSetting = sagaEnhancer(function* initAppSettingFn() {
  const initData = yield ExtensionStorageManager.initInitialData();

  PopupSettingModel.setPreventDefault(!!initData.preventDefault);

  yield put(setLocalAppSetting(initData));
});

export const onChangeLauncherIconOrder = sagaEnhancer(function* changeLauncherIconOrderFn({
  payload,
}: {
  payload: string[];
}) {
  yield ExtensionStorageManager.changeLauncherIconOrder(payload);

  yield put(setLauncherIconOrder(payload));
});

export const onChangeFeaturePopupPosition = sagaEnhancer(function* changeFeaturePopupPositionFn({
  payload,
}: {
  payload: PopupRectChange;
}) {
  // Redux first: windows save independently, and a watcher that cancels the previous run must not
  // lose the update of the other window
  yield put(setFeaturePopupPosition(payload));

  yield ExtensionStorageManager.changeFeaturePopupPosition(payload);
});

export const onChangeLauncherActiveFeature = sagaEnhancer(function* changeLauncherActiveFeatureFn({
  payload,
}: {
  payload: any;
}) {
  const item = payload;

  if (!item.multipleView) {
    if (item.isActive) {
      yield put(toggleLauncherActiveIcon(item.id));
    } else {
      yield put(forceLauncherActiveIcon(item.id));
    }
  }

  if (item.multipleView) {
    yield put(toggleLauncherActiveIcon(item.id));
  }

  let state = yield select();

  yield ExtensionStorageManager.changeLauncherActiveFeature(state.app.launcher.activeIcons);

  // Keep the opened window inside the browser window: its own saved place, or the shared fallback
  const { featurePopupPosition, featurePopupPositions } = state.app;
  const ownPosition = featurePopupPositions?.[item.id];
  const fitted = fitPopupRectIntoWindow(ownPosition ?? featurePopupPosition, {
    width: window.innerWidth,
    height: window.innerHeight,
  });

  if (fitted) {
    const change: PopupRectChange = { id: ownPosition ? item.id : undefined, position: fitted };
    yield put(setFeaturePopupPosition(change));

    yield ExtensionStorageManager.changeFeaturePopupPosition(change);
  }
});

export const onToggleLauncherActiveIcon = sagaEnhancer(function* onToggleLauncherActiveIconFn(action) {
  // After the icon is toggled in the Redux state, we need to persist the changes
  // Wait for the state to update with the new activeIcons
  const state = yield select();

  // Save the updated activeIcons to storage
  yield ExtensionStorageManager.changeLauncherActiveFeature(state.app.launcher.activeIcons);
});

export const onChangeVisibleFeatures = sagaEnhancer(function* changeVisibleFeaturesFn({
  payload,
}: {
  payload: string[];
}) {
  yield ExtensionStorageManager.changeVisibleFeatures(payload);
});

export const onToggleFeatureVisibility = sagaEnhancer(function* onToggleFeatureVisibilityFn(action) {
  yield put(toggleFeatureVisibility(action.payload as string));

  // After the feature visibility is toggled in the Redux state, persist the changes
  const state = yield select();
  // Save the updated visibleFeatures to storage
  yield ExtensionStorageManager.changeVisibleFeatures(state.app.visibleFeatures);
});

export const onChangeMinimizedFeatures = sagaEnhancer(function* changeMinimizedFeaturesFn({
  payload,
}: {
  payload: string[];
}) {
  yield ExtensionStorageManager.changeMinimizedFeatures(payload);
});

export const onToggleFeatureMinimized = sagaEnhancer(function* onToggleFeatureMinimizedFn({ payload }) {
  // payload: { featureKey: "automation", isMinimized: true/false }

  const currentState = yield select();
  const { featureKey } = payload;
  const isCurrentlyMinimized = currentState.app.minimizedFeatures?.includes(featureKey);

  if (!isCurrentlyMinimized) {
    // First click: Close current popup, minimize launcher, update storage
    // Clear all active icons (closes current popup)
    yield put(clearAllActiveIcons());
    // Add feature to minimized features
    yield put(toggleFeatureMinimized(featureKey));
  } else {
    // Second click: Close minimized, open feature popup and launcher, update storage
    // Remove feature from minimized features
    yield put(toggleFeatureMinimized(featureKey));
    // Activate the feature (open launcher and feature popup)
    yield put(forceLauncherActiveIcon(featureKey));
  }

  // After the feature minimized state is toggled in the Redux state, persist the changes
  const state = yield select();

  // Save both lists in one write so neither change can overwrite the other
  yield ExtensionStorageManager.changeMinimizedFeaturesAndActiveIcons(
    state.app.minimizedFeatures,
    state.app.launcher.activeIcons,
  );
});

export const onClearAllActiveIcons = sagaEnhancer(function* onClearAllActiveIconsFn(action) {
  yield put(clearAllActiveIcons());

  // Close all child popups when the main feature popup is closed
  yield put(closeNoteForm());
  yield put(closeElementCompare());
  yield put(closeElementDetails());

  // After the clearAllActiveIcons action is dispatched, we need to persist the changes
  // Wait for the state to update with the cleared activeIcons (empty array)
  const state = yield select();

  // Save the updated activeIcons (now empty) to storage
  yield ExtensionStorageManager.changeLauncherActiveFeature(state.app.launcher.activeIcons);
});

/** Closes one tool window; the other open windows stay. */
export const onCloseFeaturePopup = sagaEnhancer(function* onCloseFeaturePopupFn({ payload }: { payload: string }) {
  yield put(closeLauncherActiveIcon(payload));

  const state = yield select();
  const { activeIcons } = state.app.launcher;

  // Child popups (note form, element compare and details) belong to the whole panel: they go with the last window
  if (!activeIcons.length) {
    yield put(closeNoteForm());
    yield put(closeElementCompare());
    yield put(closeElementDetails());
  }

  yield ExtensionStorageManager.changeLauncherActiveFeature(activeIcons);
});

export const onChangeMinimizedLauncherPosition = sagaEnhancer(function* changeMinimizedLauncherPositionFn({
  payload,
}: {
  payload: { x: number; y: number };
}) {
  // Update Redux state first
  yield put(setMinimizedLauncherPosition(payload));

  // Then persist to storage
  yield ExtensionStorageManager.changeMinimizedLauncherPosition(payload);
});

/** Closes a minimized tool's pill without opening the tool */
export const onCloseMinimizedFeature = sagaEnhancer(function* onCloseMinimizedFeatureFn({ payload }) {
  const { featureKey } = payload as { featureKey: string };
  const current = yield select();
  if (!current.app.minimizedFeatures?.includes(featureKey)) return;

  yield put(toggleFeatureMinimized(featureKey));
  const state = yield select();
  yield ExtensionStorageManager.changeMinimizedFeatures(state.app.minimizedFeatures);
});

/**
 * Settings are one shared object, but each tab keeps its own copy. When a tab comes back into view,
 * pick up toolbar changes made in another tab; otherwise the next toggle here would write the stale
 * list back and undo them.
 */
export const onSyncSharedSettings = sagaEnhancer(function* onSyncSharedSettingsFn() {
  const stored = yield ExtensionStorageManager.getState();
  if (stored) yield put(syncSharedSettings(stored));
});
