/* eslint-disable jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */
"use client";
import { useSearchParams } from "next/navigation";
import {
  FunctionComponent,
  PropsWithChildren,
  ReactNode,
  RefCallback,
  useCallback,
  useMemo,
  useRef,
  useState,
} from "react";
import { useLocalStorage, useOnClickOutside } from "usehooks-ts";
import staticAladinOptions from "@/fixtures/defaultAladinOptions";
import { clientInitialPosition } from "@/lib/helpers";
import { SurveyLayer } from "@/lib/schema/survey";
import AladinContext, { defaultValue } from "@/contexts/Aladin";
import { useGlobalDataContext } from "@/contexts/GlobalData";
import styles from "./styles.module.css";

export interface AladinProps {
  menu?: ReactNode;
  fovRange?: Array<number>;
  options?: AladinOptions;
  disableInteraction?: boolean;
  initializeWithParams?: boolean;
  layers: Array<SurveyLayer>;
  debug?: boolean;
  embedded?: boolean;
}

export const Aladin: FunctionComponent<PropsWithChildren<AladinProps>> = ({
  children,
  fovRange,
  disableInteraction = false,
  initializeWithParams = false,
  options = {},
  layers,
  menu,
  debug = false,
  embedded
}) => {
  const { embedded: isEmbedded } = useGlobalDataContext();
  const searchParams = useSearchParams();
  const position = clientInitialPosition({ searchParams, fovRange });

  const [savedAladinOptions, setSavedAladinOptions] =
    useLocalStorage<AladinOptions>("aladin-options", {
      cooFrame: staticAladinOptions.cooFrame,
    });

  const A = useRef<A | null>(null);
  const aladin = useRef<Aladin | null>(null);
  const ref = useRef<HTMLDivElement | null>(null);

  const [hasFocus, setFocus] = useState(false);
  const [isLoading, setLoading] = useState(true);

  const onFocus = () => {
    setFocus(true);
  };

  const onBlur = () => {
    setFocus(false);
  };

  useOnClickOutside(ref, onBlur);

  const onMounted = useCallback<RefCallback<HTMLDivElement>>((node) => {
    if (node) {
      import("aladin-lite").then((module) => {
        const global: A = module.default;

        // last layer is the base and the rest stack on top in reverse
        // order. Copy rather than mutate: the Display menu renders from
        // this same array and re-renders once aladin has loaded, so
        // reversing and splicing in place made it re-draw against a
        // reordered list with its base entry removed
        const [base, ...overlays] = [...layers].reverse();

        global.init.then(() => {
          const instance = global.aladin(node, {
            ...staticAladinOptions,
            ...savedAladinOptions,
            ...options,
            survey: base.survey.path,
            ...(initializeWithParams && position),
          });

          if (debug) {
            instance.on("layerChanged", (layer, stack, action) => {
              console.info({ layer, stack, action });
            });
          }

          if (fovRange) {
            instance.setFoVRange(fovRange[0], fovRange[1]);
          }

          overlays.forEach(
            ({
              id,
              survey: {
                path,
                opacity,
                maxOrder,
                imgFormat,
                tileSize,
                showOnLoad,
                optionalLayer
              },
            }) => {
              const hips = global.HiPS(path, {
                maxOrder,
                imgFormat,
                tileSize,
                successCallback: () => {
                  if (debug) {
                    console.info("Loaded", path);
                  }
                },
                errorCallback: () => {
                  if (debug) {
                    console.info("Error loading", path);
                  }
                },
              });

              let effectiveOpacity = opacity;
              if(optionalLayer) {
                effectiveOpacity = showOnLoad ? opacity : 0;
              }

              hips.setOpacity(effectiveOpacity);

              instance.setOverlayImageLayer(hips, id);
            }
          );

          if (debug) {
            console.info(instance);
          }

          A.current = global;
          aladin.current = instance;
          ref.current = node;
          setLoading(false);
        });
      });
    }

    return () => {
      A.current = null;
      aladin.current = null;
      ref.current = null;
    };
  }, []);

  const handleSaveOptions = useCallback(
    (options: Partial<AladinOptions>) => {
      setSavedAladinOptions({ ...savedAladinOptions, ...options });
    },
    [setSavedAladinOptions]
  );

  const value = useMemo(() => {
    return isLoading || !aladin.current || !A.current
      ? defaultValue
      : {
          aladin: aladin.current,
          A: A.current,
          hasFocus,
          isLoading,
          saveOptions: handleSaveOptions,
        };
  }, [isLoading, hasFocus]);
  return (
    <main
      className={styles.viewLayout}
      data-has-menu={!!menu && (!embedded && !isEmbedded)}
    >
      <AladinContext.Provider value={value}>
        { (!embedded && !isEmbedded) && menu }
        <div className={styles.aladinWrapper}>
          <div
            className={styles.aladin}
            data-loaded={!isLoading}
            data-allow-interaction={!disableInteraction}
            ref={onMounted}
            onFocus={onFocus}
            onClick={onFocus}
            onBlur={onBlur}
            role="presentation"
          />
          {children}
        </div>
      </AladinContext.Provider>
    </main>
  );
};

Aladin.displayName = "Organism.Aladin";

export default Aladin;
