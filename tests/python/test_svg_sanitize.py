"""Sanitizing uploaded SVG icon documents."""

import unittest

from backend.ops.svg_sanitize import MAX_SVG_SOURCE, sanitize_svg


class SanitizeSvgTest(unittest.TestCase):
    def test_keeps_safe_shapes_and_internal_references(self) -> None:
        source = (
            '<svg xmlns="http://www.w3.org/2000/svg" '
            'xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 24 24">'
            "<defs><linearGradient id=\"g\">"
            '<stop offset="0%" stop-color="#fff"/>'
            "</linearGradient></defs>"
            '<path d="M0 0h24v24H0z" fill="url(#g)"/>'
            '<use xlink:href="#g"/>'
            "</svg>"
        )
        result = sanitize_svg(source)
        self.assertIn("<svg", result)
        self.assertIn('viewBox="0 0 24 24"', result)
        self.assertIn("linearGradient", result)
        self.assertIn('fill="url(#g)"', result)
        self.assertIn('href="#g"', result)

    def test_strips_a_standard_doctype_declaration(self) -> None:
        source = (
            '<?xml version="1.0" encoding="utf-8"?>'
            '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" '
            '"http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">'
            '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h1"/></svg>'
        )
        result = sanitize_svg(source)
        self.assertNotIn("DOCTYPE", result)
        self.assertIn("<path", result)

    def test_strips_scripts_events_styles_and_external_links(self) -> None:
        source = (
            '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)">'
            "<script>alert(1)</script>"
            '<foreignObject><div>bad</div></foreignObject>'
            '<a href="https://evil.test"><rect width="10" height="10"/></a>'
            '<image href="https://evil.test/x.png"/>'
            '<path d="M0 0h10" onclick="alert(1)" style="fill:red" '
            'fill="url(https://evil.test/x)"/>'
            "</svg>"
        )
        result = sanitize_svg(source)
        for forbidden in (
            "script",
            "foreignObject",
            "onload",
            "onclick",
            "style",
            "https://",
            "evil",
            "<image",
            "<a ",
        ):
            self.assertNotIn(forbidden, result)

    def test_rejects_malformed_declarations_and_non_svg_roots(self) -> None:
        cases = [
            "<svg>",
            "<div></div>",
            '<!DOCTYPE svg [<!ENTITY x "y">]><svg/>',
            '<!DOCTYPE svg [<!ELEMENT svg ANY>]><svg/>',
            '<!ENTITY x "y"><svg/>',
        ]
        for source in cases:
            with self.subTest(source=source[:20]):
                with self.assertRaises(ValueError):
                    sanitize_svg(source)

    def test_rejects_large_sources(self) -> None:
        source = '<svg xmlns="http://www.w3.org/2000/svg">' + (
            " " * (MAX_SVG_SOURCE + 1)
        ) + "</svg>"
        with self.assertRaises(ValueError):
            sanitize_svg(source)


if __name__ == "__main__":
    unittest.main()
