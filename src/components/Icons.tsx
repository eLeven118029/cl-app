// Framework7 Icons (MIT): iOS icons drawn after SF Symbols, the set Konsta's own docs use.
// Names here stay app-level so screens don't change when the set does.
import {
  ArrowUp, ArrowUpCircleFill, Calendar, Checkmark, ChevronRight, ChevronUpChevronDown, DocOnDoc, Ellipsis, GearAlt, LinkCircle, Lock, Placemark,
  Pencil, Person3, PersonBadgePlus, PersonCropCircle, Photo, Plus, Rosette, Sparkles, SquareArrowDown, SquareArrowUp,
  Trash, Xmark, type F7Icon,
} from 'framework7-icons/react';

const icon = (C: F7Icon) =>
  function Icon({ className = 'w-6 h-6' }: { className?: string }) {
    return <C className={className} aria-hidden />;
  };

export const IconCalendar = icon(Calendar);
export const IconCalendarFill = icon(Calendar); // tab bar: outline set throughout (the set has no calendar.fill)
export const IconPlus = icon(Plus);
export const IconChevron = icon(ChevronRight);
export const IconUpDown = icon(ChevronUpChevronDown);
export const IconMap = icon(Placemark);
export const IconShare = icon(SquareArrowUp);
export const IconLock = icon(Lock);
export const IconCheck = icon(Checkmark);
export const IconTrash = icon(Trash);
export const IconCopy = icon(DocOnDoc);
export const IconDownload = icon(SquareArrowDown);
export const IconTeamFill = icon(Person3);
export const IconUserFill = icon(PersonCropCircle);
export const IconSparkle = icon(Sparkles);
export const IconPhoto = icon(Photo);
export const IconArrowUp = icon(ArrowUp);
export const IconSend = icon(ArrowUpCircleFill);
export const IconTrophy = icon(Rosette);
export const IconClose = icon(Xmark);
export const IconLinkOff = icon(LinkCircle);
export const IconPencil = icon(Pencil);
export const IconPersonPlus = icon(PersonBadgePlus);
export const IconEllipsis = icon(Ellipsis);
export const IconGear = icon(GearAlt);
