export const KG_PER_LB = 0.45359237;
export const CM_PER_INCH = 2.54;
export const KM_PER_MILE = 1.609344;
export const M_PER_FT = 0.3048;

type Units = 'imperial' | 'metric';
const half = (n: number) => Math.round(n * 2) / 2;

export const distanceUnit = (u: Units) => (u === 'metric' ? 'km' : 'miles');
export const showDistance = (miles: number, u: Units) => half(u === 'metric' ? miles * KM_PER_MILE : miles);
export const readDistance = (shown: number, u: Units) => (u === 'metric' ? shown / KM_PER_MILE : shown);
export const climbUnit = (u: Units) => (u === 'metric' ? 'm' : 'ft');
export const showClimb = (ft: number, u: Units) => (u === 'metric' ? Math.round((ft * M_PER_FT) / 10) * 10 : ft);
export const weightUnit = (u: Units) => (u === 'metric' ? 'kg' : 'lb');
export const showWeight = (kg: number, u: Units) => Math.round((u === 'metric' ? kg : kgToLb(kg)) * 10) / 10;
export const readWeight = (shown: number, u: Units) => (u === 'metric' ? shown : lbToKg(shown));

export const lbToKg = (lb: number) => lb * KG_PER_LB;
export const kgToLb = (kg: number) => kg / KG_PER_LB;
