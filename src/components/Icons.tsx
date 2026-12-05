// Framework7 Icons (MIT): iOS icons drawn after SF Symbols, the set Konsta's own docs use.
// Names here stay app-level so screens don't change when the set does.
import {
  ArrowUp, Calendar, Checkmark, ChevronRight, ChevronUpChevronDown, DocOnDoc, Ellipsis, LinkCircle, Lock, MapPin,
  Pencil, Person3Fill, PersonBadgePlus, PersonCropCircleFill, Photo, Plus, Sparkles, SquareArrowDown, SquareArrowUp,
  Trash, Xmark, type F7Icon,
} from 'framework7-icons/react';

const icon = (C: F7Icon) =>
  function Icon({ className = 'w-6 h-6' }: { className?: string }) {
    return <C className={className} aria-hidden />;
  };

export const IconCalendar = icon(Calendar);
export const IconCalendarFill = icon(Calendar); // tab bar; the set has no calendar.fill
export const IconPlus = icon(Plus);
export const IconChevron = icon(ChevronRight);
export const IconUpDown = icon(ChevronUpChevronDown);
export const IconMap = icon(MapPin);
export const IconShare = icon(SquareArrowUp);
export const IconLock = icon(Lock);
export const IconCheck = icon(Checkmark);
export const IconTrash = icon(Trash);
export const IconCopy = icon(DocOnDoc);
export const IconDownload = icon(SquareArrowDown);
export const IconTeamFill = icon(Person3Fill);
export const IconUserFill = icon(PersonCropCircleFill);
export const IconSparkle = icon(Sparkles);
export const IconPhoto = icon(Photo);
export const IconArrowUp = icon(ArrowUp);
export const IconClose = icon(Xmark);
export const IconLinkOff = icon(LinkCircle);
export const IconPencil = icon(Pencil);
export const IconPersonPlus = icon(PersonBadgePlus);
export const IconEllipsis = icon(Ellipsis);
