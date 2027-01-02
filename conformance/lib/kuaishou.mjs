export default {
  name: "kuaishou",
  label: "快手小游戏",
  api: "ks",
  webGLMode: 0,
  appidEnv: "KUAISHOU_APPID",
  buildOnly: true,
  // https://open.kuaishou.com/miniGameDocs/gameDev/basic-function/subpackages.html
  mainPackageLimitMB: 6,
  rejectedSyntax: ["optional-catch", "optional-chaining", "nullish", "logical-assignment", "numeric-separator", "private-name", "static-block", "bigint-literal", "node-require"],
  projectFiles({ appid, projectname, game }) {
    return {
      "game.json": game,
      "project.config.json": {
        description: "Galacean platform-adapter conformance",
        setting: { urlCheck: false, es6: true, postcss: true, minified: true, newFeature: true },
        compileType: "game",
        libVersion: "latest",
        projectname,
        appid
      }
    };
  }
};
