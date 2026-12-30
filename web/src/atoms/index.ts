import type { Result } from "hanzi-chai";
import type { Atom, WritableAtom } from "jotai";
import { useAtomValue, useSetAtom } from "jotai";
import { atomWithStorage } from "jotai/utils";
import * as O from "optics-ts/standalone";
import type { SetStateAction } from "react";

export * from "jotai";
export * from "./analysis";
export * from "./cache";
export * from "./config";
export * from "./data";
export * from "./display";
export * from "./encoder";
export * from "./keyboard";
export * from "./optimization";
export * from "./selection";
export * from "./冻结映射";

export function useAddAtom<K extends string, V>(
  atom: WritableAtom<Record<K, V>, [SetStateAction<Record<K, V>>], void>,
) {
  const set = useSetAtom(atom);
  return (key: K, value: V) => {
    set(O.set(O.prop(key), value) as SetStateAction<Record<K, V>>);
  };
}

export function useRemoveAtom<K extends string, V>(
  atom: WritableAtom<Record<K, V>, [SetStateAction<Record<K, V>>], void>,
) {
  const set = useSetAtom(atom);
  return (key: K) => {
    set(O.remove(O.atKey(key)) as SetStateAction<Record<K, V>>);
  };
}

export function useMapAddAtom<K, V>(
  atom: WritableAtom<Result<Map<K, V>, Error>, [Map<K, V>], void>,
) {
  const set = useSetAtom(atom);
  const val = useAtomValueUnwrapped(atom);
  return (key: K, value: V) => {
    set(new Map(val).set(key, value));
  };
}

export function useMapRemoveAtom<K, V>(
  atom: WritableAtom<Result<Map<K, V>, Error>, [Map<K, V>], void>,
) {
  const set = useSetAtom(atom);
  const val = useAtomValueUnwrapped(atom);
  return (key: K) => {
    const next = new Map(val);
    next.delete(key);
    set(next);
  };
}

export function useAppendAtom<E>(
  atom: WritableAtom<E[], [SetStateAction<E[]>], void>,
) {
  const set = useSetAtom(atom);
  return (elem: E) => {
    set(O.set(O.appendTo, elem) as SetStateAction<E[]>);
  };
}

export function useExcludeAtom<E>(
  atom: WritableAtom<E[], [SetStateAction<E[]>], void>,
) {
  const set = useSetAtom(atom);
  return (index: number) => {
    set(O.remove(O.at(index)));
  };
}

export function useModifyAtom<E>(
  atom: WritableAtom<E[], [SetStateAction<E[]>], void>,
) {
  const set = useSetAtom(atom);
  return (index: number, value: E) => {
    set(O.set(O.at(index), value) as SetStateAction<E[]>);
  };
}

export function useListAtom<E>(
  atom: WritableAtom<E[], [SetStateAction<E[]>], void>,
) {
  return [
    useAtomValue(atom),
    useAppendAtom(atom),
    useExcludeAtom(atom),
    useModifyAtom(atom),
  ] as const;
}

export function useAtomValueUnwrapped<T, E>(
  atom: Atom<Result<T, E>> | Atom<Promise<Result<T, E>>>,
): T {
  const result = useAtomValue(atom);
  if (!result.ok) {
    throw result.error;
  }
  return result.value;
}

export const repertoireTypeAtom = atomWithStorage<"character" | "glyph">(
  "repertoire_page_type",
  "character",
);
