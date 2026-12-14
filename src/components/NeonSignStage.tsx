import closedLandscape from "@/assets/decommission/closed-landscape.jpg";
import closedPortrait from "@/assets/decommission/closed-portrait.jpg";

/**
 * Full-viewport decommissioned screen inspired by GTA 6 loading screens:
 * a bespoke painterly-photographic coastal holiday scene with a handcrafted
 * wooden "CLOSED" sign — art-directed separately for landscape & portrait
 * viewports, with quiet cinema drift and nothing else on screen.
 */
const NeonSignStage = () => {
  return (
    <main className="stage" aria-label="Closed">
      <h1 className="sr-only">Closed</h1>

      <div className="stage-frame">
        <picture className="stage-picture">
          <source media="(max-aspect-ratio: 1/1)" srcSet={closedPortrait} />
          <img
            src={closedLandscape}
            alt="Minimalistic weathered teak wooden beach sign with carved bone-ivory lettering reading Closed on a twilight coastal beach"
            width={1344}
            height={768}
            className="stage-img"
            loading="eager"
            decoding="sync"
            fetchPriority="high"
          />
        </picture>
      </div>

      {/* Subtle 35mm cinema grain and gentle edge vignette */}
      <div className="stage-vignette" aria-hidden="true" />
      <div className="stage-grain" aria-hidden="true" />
    </main>
  );
};

export default NeonSignStage;
