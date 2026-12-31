// «Гүйлгээ нэмэх» товч толгойн мөрөнд байрлана: агуулгыг хэзээ ч халхлахгүй.
// Нүүрэнд маягт нь өөрөө байгаа, Амжилт өөрийн «Нэмэх»-тэй тул зөвхөн Гүйлгээ (энэ сар, сараар) дээр гарна.

/** @param {{ view?: string, sheetOpen?: boolean }} state */
export const fabHidden = ({ view, sheetOpen = false } = {}) => sheetOpen || !['tx', 'history'].includes(view);
