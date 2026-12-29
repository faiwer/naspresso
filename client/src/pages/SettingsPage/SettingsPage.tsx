import { SettingFilled } from "@ant-design/icons";
import { Navigate, useParams } from "react-router";

import { BreadcrumbItem } from "../../com/layout/breadcrumbs/BreadcrumbItem";
import { MobileBreadcrumbs } from "../../com/layout/breadcrumbs/MobileBreadcrumbs";
import { Frame } from "../../com/layout/Frame";
import { PageTitle } from "../../com/layout/PageTitle";
import { useMeContextX } from "../../com/me/context";
import { nullthrows } from "../../core/helpers/nullthrows";
import { useMediaQuery } from "../../core/hooks/useMediaQuery";
import { routes, type SettingsSectionKey } from "../../core/routes";
import { SettingsNav } from "./layout/SettingsNav";
import { getSettingsGroups } from "./sections";

import styles from "./SettingsPage.module.css";

/**
 * Mounted at `/settings/:section?`. Desktop shows the sections in a sidebar
 * next to the active one. Mobile shows either the active section or, at the
 * root, their list.
 */
export const SettingsPage = () => {
  const { me } = useMeContextX();
  const { section: key } = useParams<{ section: SettingsSectionKey }>();
  const mobile = useMediaQuery("(width < 61rem)");

  const groups = getSettingsGroups(nullthrows(me));
  const sections = groups.flatMap((group) => group.sections);
  const activeSection = sections.find((section) => section.key === key);

  if (key != null && !activeSection) {
    return <Navigate to={routes.settings()} replace />;
  }

  if (!activeSection && !mobile) {
    // Redirect to the first section if no section is active. Why? The desktop
    // version shows the sidebar and has no glossary view.
    return <Navigate to={routes.settings(sections[0].key)} replace />;
  }

  const title = <PageTitle title={activeSection?.label ?? "Settings"} />;
  const content = activeSection && <activeSection.Content />;

  if (mobile) {
    const items = [
      {
        title: (
          <BreadcrumbItem
            Icon={SettingFilled}
            label="Settings"
            to={activeSection && routes.settings()}
          />
        ),
      },
      ...(activeSection
        ? [
            {
              title: <BreadcrumbItem Icon={null} label={activeSection.label} />,
            },
          ]
        : []),
    ];

    return (
      <Frame header={<MobileBreadcrumbs path={key ?? ""} items={items} />}>
        {title}
        {content ? (
          <div className={styles.mobileContent}>{content}</div>
        ) : (
          <SettingsNav groups={groups} />
        )}
      </Frame>
    );
  }

  return (
    <Frame>
      {title}
      <div className={styles.desktop}>
        <SettingsNav className={styles.sidebar} groups={groups} />
        <div className={styles.content}>{content}</div>
      </div>
    </Frame>
  );
};
