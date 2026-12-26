/** 物語のデータ（scenarios/streamer）を、ビルドに取り込んで読み込む。 */
import { loadStory, type Story } from "@sound-adv/story";
import flow from "../../../scenarios/streamer/flow.json";
import sounds from "../../../scenarios/streamer/sounds.json";
import stage from "../../../scenarios/streamer/stage.json";
import vocabulary from "../../../scenarios/streamer/vocabulary.json";

const files = import.meta.glob<string>("../../../scenarios/streamer/script/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
});

export function loadStreamerStory(): Story {
  const scripts = Object.fromEntries(
    Object.entries(files).map(([path, markdown]) => [path.slice(path.lastIndexOf("/") + 1, -".md".length), markdown]),
  );
  return loadStory({ flow, stage, vocabulary, sounds, scripts });
}
