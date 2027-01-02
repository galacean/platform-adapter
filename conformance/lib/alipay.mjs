export default {
  name: "alipay",
  label: "支付宝小游戏",
  api: "my",
  webGLMode: 0,
  appidEnv: "ALIPAY_APPID",
  buildOnly: true,
  rejectedSyntax: ["optional-catch", "optional-chaining", "nullish", "logical-assignment", "numeric-separator", "private-name", "static-block", "bigint-literal", "node-require"],
  projectFiles({ appid, projectname, game }) {
    return {
      "game.json": game,
      "mini.project.json": {
        format: 2,
        miniprogramRoot: ".",
        compileType: "game",
        compileOptions: {
          es6: true,
          compress: true
        },
        appid,
        projectname
      }
    };
  }
};
