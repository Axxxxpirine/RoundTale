const { withPodfile } = require('@expo/config-plugins');
const { mergeContents } = require('@expo/config-plugins/build/utils/generateCode');

// Recent Xcode releases refuse pods whose podspec still declares an old
// IPHONEOS_DEPLOYMENT_TARGET. Align every pod with the app's own minimum.
const MINIMUM_IOS = '16.4';

module.exports = function withPodsDeploymentTarget(config) {
  return withPodfile(config, (podfileConfig) => {
    podfileConfig.modResults.contents = mergeContents({
      tag: 'roundtale-pods-deployment-target',
      src: podfileConfig.modResults.contents,
      newSrc: [
        '    installer.pods_project.targets.each do |pod_target|',
        '      pod_target.build_configurations.each do |build_configuration|',
        "        current = build_configuration.build_settings['IPHONEOS_DEPLOYMENT_TARGET']",
        `        if current.nil? || Gem::Version.new(current) < Gem::Version.new('${MINIMUM_IOS}')`,
        `          build_configuration.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '${MINIMUM_IOS}'`,
        '        end',
        '      end',
        '    end',
      ].join('\n'),
      // After react_native_post_install, so nothing lowers the targets again.
      anchor: /:ccache_enabled => ccache_enabled\?\(podfile_properties\),/,
      offset: 2,
      comment: '#',
    }).contents;
    return podfileConfig;
  });
};
