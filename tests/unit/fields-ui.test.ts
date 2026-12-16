// @vitest-environment jsdom
/** Language presentation helpers shared by the field surfaces. */
import { afterEach, describe, expect, it } from "vitest";
import "./fakes/plugin-api";
import "./fakes/intl";
import { render } from "@testing-library/react";
import * as React from "react";
import { settings } from "../../src/core/settings";
import { noLanguageMark } from "../../src/features/fields/fields-ui";

const api = window.PluginApi as {
  libraries: { FontAwesomeSolid: Record<string, unknown> };
  components: { Icon: unknown };
};
const libraries = api.libraries.FontAwesomeSolid;
const glyph = libraries.faCommentSlash;
const Icon = api.components.Icon;

const draw = () =>
  render(React.createElement(React.Fragment, null, noLanguageMark("zxx")));

afterEach(() => {
  libraries.faCommentSlash = glyph;
  api.components.Icon = Icon;
  settings.showFlags = true;
});

describe("noLanguageMark", () => {
  it("draws the mark for the no-language value", () => {
    expect(draw().container.firstChild).toBeTruthy();
  });

  it("draws nothing when the glyph or Icon is missing, or flags are off", () => {
    delete libraries.faCommentSlash;
    expect(draw().container.firstChild).toBeNull();

    libraries.faCommentSlash = glyph;
    api.components.Icon = undefined;
    expect(draw().container.firstChild).toBeNull();

    api.components.Icon = Icon;
    settings.showFlags = false;
    expect(draw().container.firstChild).toBeNull();
  });
});
