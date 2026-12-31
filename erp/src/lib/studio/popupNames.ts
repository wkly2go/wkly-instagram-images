// 팝업 통신은 그 화면이 처음 부를 때 불러옴 (lib/lazyApi.ts · 첫 화면 묶음 한도)
import type { PopupApi } from './popupApi'
import type { PopupItemApi } from './popupItemApi'
export const POPUP_NAMES: Record<keyof PopupApi, 1> = { listPopups: 1, popup: 1, popupOfReview: 1, savePopup: 1, linkPopup: 1, setPopupPermit: 1, postPopup: 1, popupPhotos: 1, addPopupPhoto: 1, popupPhotoFile: 1, removePopup: 1 }
export const POPUP_ITEM_NAMES: Record<keyof PopupItemApi, 1> = { postedInfo: 1, findPosted: 1 }
