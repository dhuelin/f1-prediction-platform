// Raises every CocoaPods target to the app's iOS deployment target.
// Xcode 27 rejects pods that still target iOS 12-14, and `expo prebuild
// --clean` regenerates the Podfile, so the fix has to live in a plugin.
const fs = require('fs')
const path = require('path')
const { withDangerousMod } = require('expo/config-plugins')

const MARKER = '# withPodsDeploymentTarget'

module.exports = function withPodsDeploymentTarget(config, { target = '16.0' } = {}) {
  if (!/^\d+\.\d+$/.test(String(target))) {
    throw new Error(`withPodsDeploymentTarget: target must look like "16.0", got ${target}`)
  }
  return withDangerousMod(config, [
    'ios',
    (cfg) => {
      const podfile = path.join(cfg.modRequest.platformProjectRoot, 'Podfile')
      let contents = fs.readFileSync(podfile, 'utf8')
      if (contents.includes(MARKER)) return cfg
      const hook = 'post_install do |installer|'
      if (!contents.includes(hook)) {
        throw new Error('withPodsDeploymentTarget: no post_install block in Podfile')
      }
      contents = contents.replace(
        hook,
        `${hook}
    ${MARKER}
    installer.pods_project.targets.each do |t|
      t.build_configurations.each do |c|
        if c.build_settings['IPHONEOS_DEPLOYMENT_TARGET'].to_f < ${target}
          c.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '${target}'
        end
      end
    end`,
      )
      fs.writeFileSync(podfile, contents)
      return cfg
    },
  ])
}
