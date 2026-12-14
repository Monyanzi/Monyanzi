import beBackSoonLandscape from "@/assets/decommission/be-back-soon-landscape.jpg";
import beBackSoonPortrait from "@/assets/decommission/be-back-soon-portrait.jpg";

/**
 * Full-viewport decommissioned screen inspired by GTA 6 loading screens:
 * a bespoke painterly-photographic coastal holiday scene with a handcrafted
 * wooden "BE BACK SOON" sign — art-directed separately for landscape & portrait
 * viewports, with quiet cinema drift and nothing else on screen.
 */
const NeonSignStage = () => {
  return (
    <main className="stage" aria-label="Be Back Soon">
      <h1 className="sr-only">Be Back Soon</h1>

      <div className="stage-frame">
        <picture className="stage-picture">
          <source media="(max-aspect-ratio: 1/1)" srcSet={beBackSoonPortrait} />
          <img
            src={beBackSoonLandscape}
            alt="Minimalistic weathered teak wooden beach sign reading Be Back Soon on a twilight coastal beach"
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
